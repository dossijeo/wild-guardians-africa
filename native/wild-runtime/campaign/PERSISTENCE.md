# Wild Engine campaign snapshots

A save is a cut at the last committed simulation tick. The same NativeSession
contract applies to all hosts. Loading must succeed with an empty event list
and must neither advance time nor dispatch player commands.

* Preserve stable identities, positions, visible phase, health, remaining
  work, cargo ownership, queued arrivals, outstanding orders, scheduled
  groups, pauses, economy, tutorial progress and spent action identifiers.
  A partial strike owns its identifier and remaining duration. A settled
  strike can only start its successor or leave.
* Rebuild spatial bodies first, then target bindings, paths, reservations
  and lookup tables. Never serialize process handles, planner tickets or
  cached paths. Check the current footprint and occupancy before granting
  a new lease. An interrupted worker keeps the job unless it is cancelled
  or can no longer be serviced.
* The simulation owns transitions. Use Remaining for one-shot deadlines
  and Durability for damage, failure, destruction and restoration. Time is
  measured in integer microseconds. The campaign supplies balance data.
  Spatial changes and presentation observe the committed phase. A collision
  shape can require its own removal operation, never its own lifetime clock.
* Events are command-local. Tests may observe them outside the save. Economic entries and consumed
  commands remain facts of the current world. Neither is an instruction
  stream. Restore a visible gesture in progress without emitting its cue.

The version 2 wildEncounter record holds the current focus, motion state
and outstanding approach orders. Each order references a stable actor.
No alarm snapshot or step journal is accepted. A pending wave transition
may have an empty order list. The outer save format and WGP1 are unchanged.

Tests check positions at the cut, valid ownership, single settlement,
transition deadlines, progress and eventual release. A route chosen after
loading may differ from the original route. Comparing every later frame
would incorrectly constrain the planner.

See the [shared campaign checklist](NUCLEO-COMUN.md) for rule ownership,
remaining migrations and cross-platform save scenarios.
