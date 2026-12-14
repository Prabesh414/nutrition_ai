/**
 * One palette for activity state, shared by every chart that shows it.
 *
 * Chosen to stay distinguishable in greyscale as well as in colour: sleep is
 * the darkest, workout the most saturated, rest the lightest. Colour alone
 * never carries the meaning -- every chart using these also names the state
 * in text.
 */
export const STATE_COLOURS: Record<string, string> = {
  sleep: '#6B7FA3',
  rest: '#C9BFAE',
  light: '#C3A86B',
  walk: '#7E9B6A',
  workout: '#B85036',
};

export const STATE_NAMES: Record<string, string> = {
  sleep: 'Asleep',
  rest: 'Resting',
  light: 'Light activity',
  walk: 'Walking',
  workout: 'Workout',
};
