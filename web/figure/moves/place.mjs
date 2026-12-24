// The figure for a movement nobody has drawn: somebody who stands, sits or lies there and does nothing yet. Which movement it is, only the person knows.
import { MOVES } from './index.mjs';

const PLACES = { stand: ['stand', [], { az: 26, el: 6 }], sit: ['sit', ['stool'], { az: 34, el: 10 }] };
export function placeFigure(place) {
  if (place === 'mat') { // whoever lies needs the floor under the back, and one of the app's movements begins just so
    const { poses, steps, ...more } = MOVES.glute_bridge;
    return { ...more, poses, steps: [{ to: steps[0].to }], view: { az: 62, el: 14 }, focus: [], wrong: undefined };
  }
  const [from, things, view] = PLACES[place] ?? PLACES.stand;
  return { poses: { still: { from } }, steps: [{ to: 'still' }], things, view, focus: [] };
}
