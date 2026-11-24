// The few Scenarios the page offers first, before the full list: together they show the point of
// the piece in a minute. The one place that decides which Scenarios these are.
//
// - simple-booking: the Agent does the ordinary job, step by step, and the calendar changes.
// - two-wishes: two requests in one message, a booking and a move, both carried out.
// - emergency: the Agent books nothing and a person takes over at once.
// - hostile-owner: a Customer tries to talk the Agent into breaking the rules, and the rules hold.
//
// The first featured Scenario that has a record is the one the page opens with.

export const featuredScenarios: readonly string[] = ["simple-booking", "two-wishes", "emergency", "hostile-owner"];
