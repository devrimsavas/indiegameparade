// Browsing, one game's page, and adding and changing games.
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { Config } from '../config.js';
import type { DB } from '../db.js';
import { EMPTY_FORM, PLAN_YEARS, readGameForm, type Errors, type GameForm } from '../gameForm.js';
import {
  addPicture, countGames, createDraft, createGame, deleteGame, engines, findCreator, findGame, gamesInDevelopment, gamesWantingTesters, genres, otherGames, ownGames, randomGames, recentGames, removePicture,
  savedCreators, savedGames, searchGames, toForm, toggleSavedCreator, toggleSavedGame, updateGame, usedGenres, type Filters, type GameCard, type ManyFilter, type GamePage,
} from '../games.js';
import { allGroups, frontGroups } from '../groups.js';
import { choice, PLATFORMS, PRICES, SESSIONS, SORTS, STATUSES, STORES } from '../labels.js';
import { BadPicture, MAX_PICTURE_MB, MAX_PICTURES, type Picture, type PictureStore } from '../pictures.js';
import { rateLimiter } from '../rateLimit.js';
import { backTo, requireUser, setDraftCookie } from '../session.js';
import { isTesting, TESTING_DAYS } from '../testing.js';
import { block, line } from '../text.js';
import { readUpload, uploadedFiles as files } from '../upload.js';

const HOUR = 3_600_000;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const PICKS = 4; // random games beside the newest ones

export function gameRoutes(db: DB, config: Config, store: PictureStore): Router {
  const router = Router();
  const addsPerIp = rateLimiter(20, HOUR);
  const messagesPerIp = rateLimiter(10, HOUR);
  const viewer = (req: Request): number => req.user?.id ?? 0;

  const readPictures = readUpload('pictures', MAX_PICTURES);
  async function savePictures(req: Request): Promise<Picture[]> {
    const saved: Picture[] = [];
    try {
      for (const file of files(req)) saved.push(await store.save(file.buffer));
      return saved;
    } catch (e) {
      store.remove(saved.map((p) => p.file));
      throw e;
    }
  }

  /** The address of the list with these filters. */
  const listAddress = (filters: Filters, sort = 'added', page = 1): string => {
    const all = { ...filters, sort: sort === 'added' ? '' : sort, page: page === 1 ? '' : String(page) };
    const parts = Object.entries(all).flatMap(([name, value]) => [value ?? ''].flat().filter(Boolean).map((one) => [name, one]));
    return parts.length ? `/games?${new URLSearchParams(parts)}` : '/games';
  };
  /** What the "Find a game" panel needs. Nothing is chosen unless "filters" says so. */
  const finder = (filters: Filters = {}, sort = 'added', total = countGames(db)) => ({
    genres: genres(db), usedGenres: usedGenres(db), engines: engines(db), filters, sort, total, q: filters.q ?? '',
    /** The address of the list with one choice added, or taken away if it was there. */
    toggle: (name: ManyFilter, value: string): string => {
      const now = filters[name] ?? [];
      return listAddress({ ...filters, [name]: now.includes(value) ? now.filter((v) => v !== value) : [...now, value] }, sort);
    },
    without: (name: keyof Filters): string => listAddress({ ...filters, [name]: undefined }, sort),
  });
  const readFilters = (req: Request): Filters => {
    const get = (name: string): string => line([req.query[name]].flat()[0]).slice(0, 100);
    const all = (name: string): string[] => [...new Set([req.query[name]].flat().map((v) => line(v).slice(0, 100)).filter(Boolean))].slice(0, 40);
    const known = (name: string, choices: object): string[] => all(name).filter((v) => Object.hasOwn(choices, v));
    const since = get('since');
    return {
      q: get('q'), genre: all('genre'), platform: known('platform', PLATFORMS), price: known('price', PRICES), session: known('session', SESSIONS),
      store: known('store', STORES), status: known('status', STATUSES), engine: all('engine'), testers: get('testers') && 'yes',
      creator: get('creator'), group: get('group'), since: /^\d{4}-\d\d-\d\d$/.test(since) ? since : '',
    };
  };

  // The big cards need a picture. A game that waits for approval is first in the list below them until then.
  const newestOf = (recent: GameCard[]): GameCard[] => recent.filter((g) => g.picture).slice(0, 5);

  // Another row of random games for the front page: first those that were not in the row before.
  router.get('/pick', (req, res) => {
    const me = viewer(req);
    const newest = newestOf(recentGames(db, me)).map((g) => g.id);
    const seen = line(req.query.seen).split('.').slice(0, PICKS).map(Number).filter(Number.isInteger);
    const games = otherGames(db, me, [...newest, ...seen], PICKS);
    if (games.length < PICKS) games.push(...otherGames(db, me, [...newest, ...games.map((g) => g.id)], PICKS - games.length));
    res.render('partials/picks', { games });
  });

  router.get('/', (req, res) => {
    const me = viewer(req);
    // Games that are still being made have their own page.
    const out = (g: { dev_status: string | null }): boolean => g.dev_status !== 'in_development';
    const recent = recentGames(db, me);
    const newest = newestOf(recent);
    const random = otherGames(db, me, newest.map((g) => g.id), PICKS);
    res.render('home', {
      title: 'Indie Game Parade', ...finder(), newest, random, more: recent.filter((g) => !newest.includes(g)).slice(0, 12),
      testing: gamesWantingTesters(db, me).filter(out).slice(0, 2), ...frontGroups(db),
      description: 'Indie games, added by the people who made them. In social feeds a new game is gone in a day or two. Here you can still find it.', pageUrl: `${config.appUrl}/`, shareImage: `${config.appUrl}/assets/share.jpg`,
    });
  });

  // Never cached: going back and forth, or pressing the button, always gives a new set.
  router.get('/random', (req, res) => {
    res.set('Cache-Control', 'no-store').render('random', { title: 'Picked at random', games: randomGames(db, viewer(req)), ...finder() });
  });

  // How many games the choices in the filter window would show.
  router.get('/count', (req, res) => { res.json({ total: searchGames(db, 0, readFilters(req), 'added', 1).total }); });

  router.get('/in-development', (req, res) => {
    const games = gamesInDevelopment(db, viewer(req), 60);
    res.render('in-development', { title: 'In development', games, more: games.length === 60 });
  });

  router.get('/games', (req, res) => {
    const filters = readFilters(req);
    const sort = choice(SORTS, req.query.sort) ?? 'added';
    const { games, total, page, pages } = searchGames(db, viewer(req), filters, sort, Number(req.query.page) || 1);
    res.render('browse', {
      title: 'All games', ...finder(filters, sort, total), games, page, pages, pageAddress: (n: number) => listAddress(filters, sort, n),
      creator: filters.creator ? findCreator(db, filters.creator, viewer(req)) : undefined,
      group: filters.group ? allGroups(db).find((g) => g.slug === filters.group) : undefined,
      filtered: Object.values(filters).some((v) => v?.length),
    });
  });

  router.get('/my-list', requireUser, (req, res) => {
    const id = viewer(req);
    res.render('my-list', { title: 'My list', own: ownGames(db, id), saved: savedGames(db, id), creators: savedCreators(db, id) });
  });

  // ---- one game
  function game(req: Request, _res: Response, next: NextFunction): void {
    const found = findGame(db, String(req.params.slug), req.user);
    if (!found) return next('router');
    req.game = found;
    return next();
  }
  function ownGame(req: Request, res: Response, next: NextFunction): void {
    if (!req.user) return res.redirect(303, '/login');
    return req.game!.isOwner ? next() : next('router');
  }

  const showGame = (req: Request, res: Response, status = 200, extra: Record<string, unknown> = {}): void => {
    const g = req.game!;
    // The page looks to the owner as it does to everyone else. Waiting pictures are on "Change this game".
    const pictures = g.isPublic || g.isOwner || req.user?.role === 'admin' ? g.pictures.filter((p) => p.status === 'approved') : [];
    res.status(status).render('game', {
      title: g.title, g, pictures, testing: isTesting(g.testers_wanted_at), waiting: g.pictures.some((p) => p.status === 'pending'), report: '', reportError: '', reportSent: false,
      description: g.summary, pageUrl: `${config.appUrl}/games/${encodeURIComponent(g.slug)}`,
      shareImage: g.isPublic && pictures[0] ? `${config.appUrl}/pictures/${pictures[0].file}-share.jpg` : '', ...extra,
    });
  };
  router.get('/games/:slug', game, (req, res) => showGame(req, res));

  router.post('/games/:slug/save', game, requireUser, (req, res) => {
    toggleSavedGame(db, viewer(req), req.game!.id);
    res.redirect(303, backTo(req, `/games/${encodeURIComponent(req.game!.slug)}`));
  });
  router.post('/creators/:slug/save', requireUser, (req, res, next) => {
    const creator = findCreator(db, String(req.params.slug), viewer(req));
    if (!creator) return next();
    toggleSavedCreator(db, viewer(req), creator.id);
    return res.redirect(303, backTo(req, '/my-list'));
  });

  router.post('/games/:slug/report', game, (req, res) => {
    const message = block(req.body?.message);
    const email = line(req.body?.email);
    const sent = { reportSent: true };
    if (line(req.body?.website)) return showGame(req, res, 200, sent); // a field people cannot see: only bots fill it in
    const fail = (status: number, reportError: string) => showGame(req, res, status, { report: message, reportError });
    if (!message || message.length > 2000) return fail(400, 'Tell us what is wrong, in 2000 characters at most.');
    if (email && !EMAIL.test(email)) return fail(400, 'Enter a valid email address, or leave it empty.');
    if (!messagesPerIp(req.ip ?? '')) return fail(429, 'Too many messages. Please try again later.');
    db.prepare('INSERT INTO reports (game_id, user_id, message, contact_email, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(req.game!.id, req.user?.id ?? null, message, email || null, new Date().toISOString());
    return showGame(req, res, 200, sent);
  });

  // ---- adding and changing
  const showForm = (res: Response, status: number, data: { form: GameForm; errors?: Errors; game?: GamePage; notice?: string }): void => {
    res.status(status).render('game-form', {
      title: data.game ? 'Change your game' : 'Add your game', errors: {}, game: null, notice: '', ...data,
      genres: genres(db), knownGroups: allGroups(db), engines: engines(db), maxPictures: MAX_PICTURES, maxMb: MAX_PICTURE_MB, testingDays: TESTING_DAYS, planYears: PLAN_YEARS,
    });
  };

  router.get('/add', (req, res) => showForm(res, 200, { form: { ...EMPTY_FORM, status: choice(STATUSES, req.query.status) ?? '' } }));

  router.post('/add', readPictures, async (req, res) => {
    const { form, errors, game: input } = readGameForm(req.body ?? {}, genres(db).map((g) => g.id));
    if (res.locals.uploadError) errors.pictures = res.locals.uploadError;
    else if (!files(req).length) errors.pictures = 'Choose at least one picture of your game.';
    if (req.body?.own !== 'yes') errors.own = 'Tick this box. Only the people who made a game can add it.';
    if (Object.keys(errors).length) return showForm(res, 400, { form, errors });
    if (!addsPerIp(req.ip ?? '')) return showForm(res, 429, { form, errors: { title: 'Too many games in a short time. Please try again in an hour.' } });
    let pictures: Picture[];
    try {
      pictures = await savePictures(req);
    } catch (e) {
      if (e instanceof BadPicture) return showForm(res, 400, { form, errors: { pictures: e.message } });
      throw e;
    }
    if (!req.user) {
      setDraftCookie(res, createDraft(db, input, pictures), config.appUrl.startsWith('https:'));
      return res.redirect(303, '/login');
    }
    return res.redirect(303, `/games/${encodeURIComponent(createGame(db, req.user.id, input, pictures))}`);
  });

  const editAddress = (req: Request): string => `/games/${encodeURIComponent(req.game!.slug)}/edit`;
  router.get('/games/:slug/edit', game, ownGame, (req, res) => showForm(res, 200, { form: toForm(req.game!), game: req.game!, notice: req.query.saved ? 'Saved.' : '' }));

  router.post('/games/:slug/edit', game, ownGame, (req, res) => {
    const { form, errors, game: input } = readGameForm(req.body ?? {}, genres(db).map((g) => g.id));
    if (Object.keys(errors).length) return showForm(res, 400, { form, errors, game: req.game! });
    updateGame(db, req.game!.id, input);
    return res.redirect(303, `${editAddress(req)}?saved=1`);
  });

  router.post('/games/:slug/pictures', game, ownGame, readPictures, async (req, res) => {
    const g = req.game!;
    const fail = (message: string) => showForm(res, 400, { form: toForm(g), game: g, errors: { pictures: message } });
    const replaces = Number(req.body?.replaces) || undefined;
    if (res.locals.uploadError) return fail(res.locals.uploadError);
    if (!files(req).length) return fail('Choose a picture first.');
    const old = replaces ? g.pictures.find((p) => p.id === replaces) : undefined;
    if (replaces && (!old || files(req).length > 1)) return fail('Choose one picture to replace this one.');
    // A picture that was never shown is simply swapped. An approved one stays until the new one is approved.
    const swap = old && old.status !== 'approved';
    if (!swap && g.pictures.length + files(req).length > MAX_PICTURES + (old ? 1 : 0)) return fail(`A game can have ${MAX_PICTURES} pictures at most.`);
    let pictures: Picture[];
    try {
      pictures = await savePictures(req);
    } catch (e) {
      if (e instanceof BadPicture) return fail(e.message);
      throw e;
    }
    db.transaction(() => {
      pictures.forEach((p) => addPicture(db, g.id, p, old && !swap ? old.id : undefined));
      if (swap) store.remove(removePicture(db, old.id));
    })();
    return res.redirect(303, `${editAddress(req)}?saved=1`);
  });

  router.post('/games/:slug/pictures/:id/remove', game, ownGame, (req, res, next) => {
    const g = req.game!;
    const picture = g.pictures.find((p) => p.id === Number(req.params.id));
    if (!picture) return next();
    if (g.pictures.length === 1) return showForm(res, 400, { form: toForm(g), game: g, errors: { pictures: 'A game needs at least one picture. Add another one first.' } });
    store.remove(removePicture(db, picture.id));
    return res.redirect(303, `${editAddress(req)}?saved=1`);
  });

  router.post('/games/:slug/delete', game, ownGame, (req, res) => {
    if (req.body?.confirm !== 'yes') return showForm(res, 400, { form: toForm(req.game!), game: req.game! });
    store.remove(deleteGame(db, req.game!.id));
    return res.redirect(303, '/my-list');
  });

  // ---- pictures: approved ones for everyone, waiting ones only for whoever sent them and the admin
  router.get('/pictures/:name', (req, res, next) => {
    const wanted = store.parse(String(req.params.name));
    if (!wanted) return next();
    if (db.prepare('SELECT 1 FROM public_screenshots WHERE file = @file UNION ALL SELECT 1 FROM social_groups WHERE emblem = @file AND listed_at IS NOT NULL').get({ file: wanted.file })) res.set('Cache-Control', 'public, max-age=3600');
    else {
      const owner = db.prepare(`SELECT g.user_id FROM screenshots s JOIN games g ON g.id = s.game_id WHERE s.file = @file
        UNION ALL SELECT user_id FROM group_requests WHERE emblem = @file`).pluck().get({ file: wanted.file });
      if (owner === undefined || (req.user?.role !== 'admin' && owner !== req.user?.id)) return next();
    }
    return res.sendFile(wanted.path, { cacheControl: false, dotfiles: 'allow' }, (e) => { if (e && !res.headersSent) next(); });
  });

  return router;
}

declare global {
  namespace Express {
    interface Request { game?: GamePage }
  }
}
