import { describe, expect, it } from "vitest";

import { namedAsFormat } from "./tools";

/** Live QA, 26 Dec 2026: "sure, lets see what that looks like" asked to see the draft, and was read as "like <C>'s form". */
type Row = Parameters<typeof namedAsFormat>[1][number];
const person = (id: string, firstName: string, lastName: string) => ({ id, firstName, lastName, preferredFirstName: null, salonIds: [] }) as unknown as Row;
const ROSTER = [person("1", "Tobin", "Marsh"), person("2", "Rowan", "Kestrel"), person("3", "Remy", "Calder")];
const DETAILS = "start date january 4th. , training will be with tobin marsh, dm would be rowan kestrel in this instance,";

describe("namedAsFormat", () => {
  it.each([
    [[DETAILS, "sure, lets see what that looks like"]],
    [[DETAILS, "i think this looks good for a test.  what does the draft look like"]],
    [["training with tobin marsh, lets see what that looks like"]],
    [[DETAILS, "looks like a good plan"]],
  ])("asking to see the draft names no one's form: %j", (messages) => expect(namedAsFormat(messages, ROSTER)).toEqual([]));

  it.each([
    ["i need it to be in the format of Tobin Marsh's ca"],
    ["it needs to look exactally the same as tobin but with this"],
    ["same as tobin marsh's"],
    ["Tobin Marsh completed 237 transactions.\nIt needs to look like this format"],
  ])("another person's form as the model: %s", (message) => expect(namedAsFormat([message, "yes"], ROSTER)).toEqual(["Tobin Marsh"]));
});
