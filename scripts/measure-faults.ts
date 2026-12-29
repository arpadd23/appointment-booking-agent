// Plays the fault cases of src/faults/ with the scripted Agents and prints the table on standard
// output. No model is called. Run with `npm run faults:measure`.

import { faultTable, measureFaults } from "../src/faults/measure";

console.log(faultTable(await measureFaults()));
