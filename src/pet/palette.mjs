// Palette slots. Sprite frames are index maps into these semantic slots, so a
// "look" is nothing more than a mapping from slot -> colour. Adding a dog later
// means adding frames, not touching the colour system.
export const SLOT = {
  NONE: 0,
  OUT: 1,
  FUR: 2,
  DARK: 3,
  LIGHT: 4,
  BELLY: 5,
  EYE: 6,
  PUPIL: 7,
  NOSE: 8,
  INNER: 9,
  STRIPE: 10,
  GLINT: 11,
};

export const SLOT_NAME = {
  1: 'out',
  2: 'fur',
  3: 'dark',
  4: 'light',
  5: 'belly',
  6: 'eye',
  7: 'pupil',
  8: 'nose',
  9: 'inner',
  10: 'stripe',
  11: 'glint',
};

export const LOOKS = {
  ginger: {
    id: 'ginger',
    label: 'Ginger Tabby',
    out: '#2f1a12',
    fur: '#e08a35',
    dark: '#b8651f',
    light: '#f4bd72',
    belly: '#fbe8cc',
    eye: '#8ee06a',
    pupil: '#14261a',
    nose: '#d9736f',
    inner: '#f2b8a6',
    stripe: '#a85a1c',
    glint: '#fff8ea',
  },
  tuxedo: {
    id: 'tuxedo',
    label: 'Tuxedo',
    out: '#0b0d12',
    fur: '#262b36',
    dark: '#171b23',
    light: '#3a4152',
    belly: '#eef2f8',
    eye: '#ffd166',
    pupil: '#1a1408',
    nose: '#c98f95',
    inner: '#d8a3aa',
    stripe: '#171b23',
    glint: '#ffffff',
  },
  calico: {
    id: 'calico',
    label: 'Cream Calico',
    out: '#5c4530',
    fur: '#f0dfbe',
    dark: '#d5bd93',
    light: '#fff6e4',
    belly: '#fffdf6',
    eye: '#5aa9ff',
    pupil: '#101a2b',
    nose: '#e19a9a',
    inner: '#f0bdb0',
    stripe: '#c99a5f',
    glint: '#ffffff',
  },
  shadow: {
    id: 'shadow',
    label: 'Shadow',
    out: '#120f19',
    fur: '#3b3358',
    dark: '#282142',
    light: '#564d7a',
    belly: '#b7aed6',
    eye: '#ff5d73',
    pupil: '#160a10',
    nose: '#a8667a',
    inner: '#8f6a86',
    stripe: '#282142',
    glint: '#ffe6ef',
  },
  snow: {
    id: 'snow',
    label: 'Snow',
    out: '#4a5566',
    fur: '#e9eef5',
    dark: '#c3ccd9',
    light: '#ffffff',
    belly: '#ffffff',
    eye: '#3fb8ff',
    pupil: '#0d1a26',
    nose: '#e79aa2',
    inner: '#f4c2c8',
    stripe: '#cdd6e3',
    glint: '#ffffff',
  },
};

export const LOOK_IDS = Object.keys(LOOKS);

export function getLook(id) {
  return LOOKS[id] || LOOKS.ginger;
}

// Same slot names as a look, so one painter serves both sprites.
// The fish is deliberately a cold saturated blue: it has to separate from the
// cat's ginger and stay readable on a light desktop (the near-black outline) and
// on a dark one (the bright back).
export const FISH_PALETTE = {
  out: '#0c1c27',
  fur: '#3f9ec4',
  dark: '#276b8c',
  light: '#8fd6ee',
  belly: '#276b8c',
  eye: '#08131c',
  pupil: '#08131c',
  nose: '#08131c',
  inner: '#276b8c',
  stripe: '#276b8c',
  glint: '#ffffff',
};
