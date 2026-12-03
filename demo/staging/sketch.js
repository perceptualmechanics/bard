// "The Understudy, in type": the script of the motion sketch the motion
// renderer is measured against. One line differs from the sketch: "IDA puts
// on the mask of THE QUEEN." is written the way bard.js reads a mask ("puts
// on the queen mask"), and the cast names the mask.
export const SKETCH = `Title: The Understudy, in type
Credit: A bard.js motion demo

FADE IN:

INT. AN EMPTY THEATRE - NIGHT

LIGHTS UP.

WIDE ON THE STAGE.

A single *ghost light* burns.

IDA enters.

IDA
Is anyone here?

(beat)

TOMAS enters.

TOMAS
Only me. And the *ghost light*.

IDA crosses to center.

CLOSE ON IDA.

IDA
She isn't coming back...

TOMAS
Curtain is at eight.

IDA
I know every line. I just don't know if they're mine--

TOMAS
They're *yours* now.

(beat)

IDA puts on the queen mask.

SPOT ON IDA.

PUSH IN ON IDA.

IDA
MY LORDS!

IDA
The queen is dead.

(beat)

IDA
Long live the queen.

BLACKOUT.
`;

// Ida leads in a serif italic, near-white; Tomas speaks in mono, steel grey.
export const SKETCH_CAST = {
  ida: { name: 'Ida', face: 'serif', archetypeMasks: { queen: { name: 'The Queen' } } },
  tomas: { name: 'Tomas', face: 'mono' },
};
