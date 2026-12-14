// Colours and type from the prototype: near-black ground, white ink, coral accent for groups and Join.
export const color = {
  bg: '#0b0b0f',
  card: '#17171e',
  line: '#2a2a33',
  ink: '#f6f5f8',
  mute: '#a3a1ad',
  acc: '#ff6a4d',
  accInk: '#1a0b07',
  ok: '#3ccf8e',
  field: '#14141a',
  tag: '#24232c',
  tagInk: '#d9d7e0',
  bubble: '#1d1c24',
  tabBar: '#0e0e13',
} as const;

export const font = {
  regular: 'Figtree_400Regular',
  medium: 'Figtree_500Medium',
  semibold: 'Figtree_600SemiBold',
  bold: 'Figtree_700Bold',
  heavy: 'Figtree_800ExtraBold',
} as const;

export const space = { page: 16 } as const;

/** For a text field inside a styled box: no browser focus ring on web (the box is the field). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const noOutline: any = { outlineStyle: 'none' };
