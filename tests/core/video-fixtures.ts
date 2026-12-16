/**
 * An invented piece that says its whole-piece rules again in every shot, in
 * the same words and in others, the way a writer who is afraid the model
 * forgets does: what the near-repeat pointers and the final pass are for
 * (D-84). A grey cat, a teapot and a wind-up duck; nothing in it comes from
 * any real piece or channel.
 */
export function repetitivePiece(): Record<string, any> {
  const shots = [
    ["wide", "The teapot lid rattles on the shelf", "Mochi's ears turn toward the shelf"],
    ["medium", "The wind-up duck walks past the teapot", "Mochi lowers her chin to the table"],
    [
      "close-up",
      "Steam lifts the teapot lid a finger's width",
      "Mochi leans back on her hind legs",
    ],
    ["medium", "The duck bumps the teapot and tips over", "Mochi stretches one paw to the duck"],
    ["wide", "The teapot pours itself over the table edge", "Mochi lifts both paws out of the tea"],
    ["close-up", "The duck's key turns by itself", "Mochi looks from the key to the lens"],
    ["medium", "The duck stands up in the puddle", "Mochi pushes the lid back with her nose"],
    ["wide", "The duck walks off the table", "Mochi sits down in the puddle"],
  ] as const;
  return {
    schema: "bungo-script/v1",
    goal_ref: "goal-1",
    piece: {
      total_seconds: 40,
      art_direction:
        "Soft gouache painting with visible paper grain. Warm cream and sage palette, thin brown outlines.",
      cards: [],
      extra_cards: [
        {
          id: "mochi",
          names: "Mochi",
          text: "a small grey cat with a folded left ear and a red wool collar; the collar never comes off",
        },
        {
          id: "teapot",
          names: "the teapot",
          text: "round white enamel, a blue rim, one chipped spout",
        },
      ],
      performance: "Mochi keeps a flat, unimpressed face from the first second to the last.",
      sound: "Quiet kitchen room tone, a clock ticking far away. No background music.",
      negatives: [
        "no background music",
        "a collar that comes off the grey cat",
        "a teapot without the chipped spout",
        "a second cat",
      ],
      continuity: {
        space: "The table runs left to right; the teapot stays screen left of Mochi.",
        light: "Morning light falls from the window on the right.",
      },
      punchline: {
        seconds: [35, 40],
        setup: "Mochi has waited for her tea all morning.",
        beat: "The duck leaves.",
        reaction: "Mochi sits in the tea.",
      },
    },
    scenes: shots.map(([size, event, reply], k) => ({
      id: `scene-${k + 1}`,
      picture: `The grey cat with the folded left ear and the red wool collar sits at the table, the teapot screen left of her. ${event}, then ${reply.toLowerCase()}`,
      voiceover: null,
      timing_seconds: 5,
      on_screen: null,
      camera: {
        shot_size: size,
        camera_move: "locked off",
        motivation: "the duck",
        lens: "50mm",
        focus: "deep",
        light: `Morning light from the window on the right, warm cream and sage palette${k % 2 === 0 ? "" : ", thin brown outlines"}`,
        transition_in: k === 0 ? "cut in from black" : "hard cut",
        transition_out: k === 7 ? "cut to black" : "hard cut",
        vfx: null,
      },
      beats: [
        {
          seconds: [0, 2.5],
          action: `${event}.`,
          camera: "Locked-off frame, the camera does not move",
          performance: "Mochi's face stays flat and unimpressed.",
          sound: "The clock ticking far away in the quiet kitchen.",
        },
        {
          seconds: [2.5, 5],
          action: `${reply}.`,
          performance: "Still the same flat, unimpressed face; one slow blink.",
        },
      ],
    })),
  };
}
