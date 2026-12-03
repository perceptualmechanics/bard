// The staging demo: a short original scene that uses every direction in the
// vocabulary table at least once, the understudy's mask included. Scenes 2 and 5 give no camera directions,
// so they show the default camera.
export const SOURCE = `Title: The Understudy
Credit: A bard.js staging demo

FADE IN:

INT. AN EMPTY THEATRE - NIGHT

A bare stage. One ghost light, and a house of empty seats.

LIGHTS UP.

IDA enters.

IDA crosses downstage center.

WIDE ON THE EMPTY HOUSE.

IDA
My lords...
(beat)
No. My lords, the queen is dead.

CLOSE ON IDA.

PUSH IN.

IDA
Long live the queen.

MATCH CUT TO:

INT. THE WINGS - CONTINUOUS

BEN, the stage manager, stops dead, clipboard to his chest.

BEN
Nobody's called for tonight.

BEN crosses stage right.

BEN
Hello?

SMASH CUT TO:

INT. AN EMPTY THEATRE - CONTINUOUS

IDA
Who calls?

BEN enters.

BEN crosses upstage left.

ANGLE ON BEN.

BEN
You're the understudy.

IDA turns to BEN.

IDA
I was. She left this afternoon.

BEN turns to IDA.

POV BEN.

Pause.

BEN crosses to IDA.

INSERT: THE CALL SHEET, ONE NAME CROSSED OUT.

PAN TO BEN.

BEN
Then you're on tomorrow.

LIGHTS DOWN.

SPOT ON IDA.

IDA
Then let me finish tonight.
(pause)

PULL BACK.

BEN turns away.

BEN exits stage right.

DISSOLVE TO:

INT. THE SAME STAGE - OPENING NIGHT

The house is full. We never see them; we hear them settle.

IDA enters.

IDA crosses center stage.

IDA puts on the queen mask.

CLOSE ON IDA.

IDA
My lords, the queen is dead.

IDA'S POV.

Beat.

IDA
Long live the queen.

PULL BACK.

IDA takes off the mask.

BLACKOUT.

CUT TO:

INT. THE WINGS - LATER

BEN
(quietly)
She was good.

FADE OUT.
`;

export const CAST = {
  ida: { name: 'Ida', color: '#c9a227', archetypeMasks: {
    queen: { color: '#eee4cf', lines: ['/\\/\\/\\', '- -', '---'] },
  } },
  ben: { name: 'Ben', color: '#3a6b8a' },
};
