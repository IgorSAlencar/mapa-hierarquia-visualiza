# Expressinho: climbing atlas

Generated with the built-in ImageGen tool, using `mini-igor-sprites.png` and
`expressinho-walk-v2.png` as appearance references. The final transparent PNG
is `expressinho-climb-v1.png` (1086 × 1448).

The generated rows are not a uniform grid. Runtime source rectangles in
`src/lib/expressinhoClimbFrames.ts` preserve full fingertips and shoe outlines.
Frames cover anticipation, hand reach, grip/pull, knee support, recovery,
descent and landing. Leftward movement mirrors the same artwork.

## Initial prompt

Use case: identity-preserve. Asset type: professional 2D game character sprite atlas for climbing/vaulting UI obstacles.
Input 1 original Expressinho atlas: preserve exact identity and polished pixel art, mature friendly chibi man with swept dark hair and short beard, navy rolled-sleeve shirt, beige chinos, brown belt/shoes. Input 2 walk atlas is additional appearance reference.
Create NEW transparent PNG atlas with SIXTEEN distinctly drawn poses, exactly FOUR columns by FOUR rows, portrait 3:4 canvas preferably 1536x2048, each cell 384x512. Reading order left-to-right top-to-bottom. No background, shadows, platforms, scenery, text, labels or grid. True alpha transparency and clean dark outlines without chroma-key fringes. Every full character fits inside its own cell with padding, constant character scale, pelvis horizontally aligned to cell center; use same body/head size as input 1. Character always faces RIGHT, side/three-quarter side view; not front-facing.
Show an authentic animator's detailed CLIMB AND VAULT sequence, hands and fingers visibly changing with shoulder and elbow articulation, weight transfer, knee lift, balance, landing. TWO arms and TWO legs only. Hands curl naturally when gripping an invisible ledge slightly ahead of character, then push down to lift body. Do not include the ledge itself. Body moves in code, so do not translate each figure arbitrarily in its cell. Preserve stable hair/face and clothes, expressive effort but friendly.
Frames 1–16:
1 anticipation squat with both knees flexed, arms drawn back.
2 forward reach, open palm at shoulder level, knees loading.
3 launch, legs extend, both arms swing forward-up.
4 airborne reach: leading open hand reaches up-forward, following hand preparing.
5 both hands gripping imaginary ledge at forehead height, elbows almost extended, feet hanging with bent knees.
6 hanging and pulling: elbows begin bending, shoulder muscles engaged, one knee lifted.
7 stronger pull: chest towards hands, elbows bend further, trailing knee tucks.
8 leading hand presses down, other hand advances, hips rise, leading knee bends towards the ledge.
9 knee mounts top: one knee raised high ahead, hands push downward near waist, torso leaning forward.
10 transition over the lip: elbows straighten while pushing down, leading foot moves underneath torso.
11 body rises to stand, leading hand releases, other hand balances.
12 balanced standing-ready pose on the top, knees soft, both hands relax; this must connect to the walking sprite.
13 push off to hop down: knees extend, hands open and lift for balance.
14 airborne descent: both knees bend slightly, arms extended forward and apart to balance, feet below hips.
15 soft landing squat: both shoes on the same ground baseline, knees deeply flexed, arms forward cushioning.
16 recovery upright: legs extend gently, one hand lowers, friendly composed expression, transitions back to idle/walk.
Constraints: detailed visible fingers and palms, clear changing arm positions in consecutive climbing frames, credible body mechanics, stable cell registration, preserve character design, full body with no clipping. All 16 must be distinct action frames, not repeated poses.

## Registration edit prompt

Use case: precise-object-edit. Edit target: the 16-frame climbing/vaulting atlas. Preserve the same identity, clothing, pixel art, sixteen ordered action poses, 4 columns x 4 rows, portrait 3:4 aspect ratio. Correct only sprite registration and clipping: fit EVERY complete character including fingertips and shoes entirely within its own exact equal-sized cell, with at least 6% transparent margin on left and right. In particular the reaching hands in top-row frames 2, 3 and 4 must never extend outside their cell or be cropped. Uniformly reduce every figure around its pelvis anchor as necessary, keeping exactly the same head/body scale in all 16 poses. Align the ground shoe baseline of the crouch, stand and landing frames at 94% of their respective cell height; hanging frames keep natural tucked legs. Clean edges without red/green fringe, true transparent alpha background everywhere. No text, grid, platform, props, background or new limb. Every fingertip clearly intact. This image will be sliced into an exact four-column/four-row game atlas, so no pixel from one figure may bleed into a neighboring cell. Keep it clean and professional.
