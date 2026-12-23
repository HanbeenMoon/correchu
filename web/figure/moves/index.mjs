// Every movement of the figure, by exercise id. The parts of a movement: poses and steps (../pose.mjs), view, side (which side a one-sided movement
// shows), focus (regions in colour), things (../things.mjs), hold and planted (contacts), rest (more contacts, for the balance check), wrong (the common
// mistake), stay (the pose that is held while the person holds still).
import{BASES}from'./base.mjs';
import stand from'./stand.mjs';
import seated from'./seated.mjs';
import floor from'./floor.mjs';

export{BASES};
export const MOVES=Object.freeze({...stand,...seated,...floor});
