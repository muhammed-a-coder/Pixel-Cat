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
  },
};

export const LOOK_IDS = Object.keys(LOOKS);

export function getLook(id) {
  return LOOKS[id] || LOOKS.ginger;
}

// Same slot names as a look, so one painter serves both sprites.
export const FISH_PALETTE = {
  out: '#12212e',
  fur: '#6fc9e2',
  dark: '#3d8fae',
  light: '#cdeffb',
  belly: '#57b6d4',
  eye: '#0b1620',
  pupil: '#0b1620',
  nose: '#0b1620',
  inner: '#3d8fae',
  stripe: '#3d8fae',
};
