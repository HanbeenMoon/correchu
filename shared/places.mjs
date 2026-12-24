// Where somebody sets up the computer. Only somebody with more than one place needs names. Until version 3 a place was its own name, and records and
// framings are kept under it: such a name stays the id. A place that is deleted leaves its name behind, for the records made there.
import { newId } from './book.mjs';

export const PLACE_LETTERS = 30;
const tidy = (name) => String(name ?? '').trim().slice(0, PLACE_LETTERS);
const one = (p) => (typeof p === 'string' ? (p ? { id: p, name: p } : null) : p && typeof p.id === 'string' && p.id && typeof p.name === 'string' && p.name ? { id: p.id, name: p.name } : null);

/** { list: [{ id, name }], place: the id of the chosen one, or '' } */
export function readPlaces(config) {
  const list = (Array.isArray(config?.places) ? config.places : []).map(one).filter(Boolean), chosen = typeof config?.place === 'string' ? config.place : '';
  if (chosen && !list.some((p) => p.id === chosen) && !Object.hasOwn(config.gonePlaces ?? {}, chosen) && !/^pl_/.test(chosen)) list.push({ id: chosen, name: chosen });
  return { list, place: list.some((p) => p.id === chosen) ? chosen : '' };
}

/** The name a record shows for its env.place: the present one, else the one last known. */
export const placeName = (config, id) => readPlaces(config).list.find((p) => p.id === id)?.name ?? config?.gonePlaces?.[id] ?? (/^pl_/.test(id ?? '') ? '' : id ?? '');

// What follows returns the change to the settings, or null when there is nothing to change.
const taken = (list, name, but) => list.some((p) => p.id !== but && p.name === name);

export function addPlace(config, text) {
  const { list, place } = readPlaces(config), name = tidy(text); if (!name || taken(list, name)) return null;
  const id = newId('pl'), patch = { places: [...list, { id, name }], place: place || list[0]?.id || id };
  // The first name is given to the place where the camera was set up so far.
  const { '': unnamed, ...framed } = config.frameRef ?? {};
  if (!list.length && unnamed) patch.frameRef = { ...framed, [id]: unnamed };
  return patch;
}

export function renamePlace(config, id, text) {
  const { list, place } = readPlaces(config), name = tidy(text); if (!name || taken(list, name, id) || !list.some((p) => p.id === id && p.name !== name)) return null;
  return { places: list.map((p) => (p.id === id ? { id, name } : p)), place };
}

/** Its framing goes with it. Its records stay. */
export function dropPlace(config, id) {
  const { list, place } = readPlaces(config), gone = list.find((p) => p.id === id); if (!gone) return null;
  const rest = list.filter((p) => p.id !== id), { [id]: _, ...frameRef } = config.frameRef ?? {};
  return { places: rest, place: place && place !== id ? place : rest[0]?.id ?? '', frameRef, gonePlaces: { ...config.gonePlaces, [id]: gone.name } };
}
