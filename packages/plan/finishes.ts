import type { Room } from "./model.ts";

/** What a floor is made of. The plan view and the 3D view both draw it. */
export type FloorFinish = "boards" | "tile";

const WET = /\b(bath(room)?s?|en[- ]?suite|shower|wet ?room|wc|w\.c|toilet|lavatory|powder|laundry|utility|washroom|restroom)\b/i;

/** The floor of a room, or of an enclosure without a name. The plan stores no finishes yet, so wet rooms go by name. */
export function floorFinish(room: Pick<Room, "name"> | undefined): FloorFinish {
  return room && WET.test(room.name) ? "tile" : "boards";
}
