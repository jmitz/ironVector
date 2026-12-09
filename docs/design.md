# Game Design Notes

## Concept
First-person tank combat in a wireframe vector world. The player sits in an
enclosed cockpit and drives with two tread levers grabbed with the controllers.
Enemy tanks hunt the player; obstacles block movement and shells.

## Core loop
Spot enemies on radar → look at the enemy to swing the head-aimed turret onto it → fire when
TARGET LOCK shows → dodge incoming shells. Every 3 kills adds another
simultaneous enemy (max 4) and enemies reload faster.

## Controls (Quest Touch)
| Input | Action |
|-------|--------|
| Head direction | Aim turret (held while looking down at instruments) |
| Grips | Grab drive levers |
| Triggers | Fire / start |
| B / Y | Recenter seat |
| Thumbsticks, A / X | Unused |

## Comfort
The enclosed cockpit with a limited front window is a fixed reference frame,
which reduces motion sickness from turning. Turn rate is capped at ~52°/s.

## Performance budget
Quest targets 72–90 Hz. Keep draw calls low, prefer compressed textures (KTX2) and Draco/Meshopt-compressed .glb models.
