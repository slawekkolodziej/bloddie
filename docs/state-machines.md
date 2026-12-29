# State machines

How Bloddie runs the state machines of `.lottie` files, for people who design them. The [player's README](../packages/player#use-a-state-machine) explains how to start and control one.

- **Clicks:** a layer reacts inside its box, also where the layer has holes or a mask. To make an invisible button, use a shape without a fill or with a transparent fill. A layer that is hidden, fully transparent, or not on the timeline at that moment doesn't react.
- **Start a state again:** entering a state that already plays doesn't restart it. To restart it, for example for a drum pad, add an entry action with the first frame of the segment: `"entryActions": [{ "type": "SetFrame", "value": 60 }]`.
- **Blends:** a blend moves points, colors and sizes to the start of the next state. Until it ends, the state machine ignores everything else, and there are no `frame` events. Blends are silent.
- **Exit actions** also run when a global state takes over.
- **Timing:** a state starts at the moment your code fires the event. Sounds in it are on time.
- **Out of view,** the state machine stops until it is visible again.
- **Less motion:** for visitors who ask for less motion, endless states show their first frame.
- **Limits:** a state machine can have 8 MB of text and react to the pointer on 256 layers. Other layers are ignored, and `info.warnings` says so.
- State machines of dotLottie version 1 don't work.
- **Compiled:** the build compiles a file with its state machine, and it behaves the same. Three things need the engine, and the build report says so: a blend, a state that shows another animation of the file, and an action that changes the theme.

Events have the names and details of dotlottie-web. Two things are different there:

- dotlottie-web can change to another state in the middle of a blend.
- dotlottie-web doesn't run exit actions when a global state takes over.

