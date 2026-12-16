import Svg, { Circle, Path } from 'react-native-svg';
import { color as C } from '../lib/theme';

type P = { size?: number; color?: string };

export const Check = ({ size = 12, color = C.ok }: P) => (
  <Svg width={size} height={size} viewBox="0 0 12 12">
    <Path d="M2 6.5l2.5 2.5L10 3.5" stroke={color} strokeWidth={2} fill="none" />
  </Svg>
);

const TAB_PATHS = {
  movies: <Path d="M4 5h16v14H4zM8 5v14M16 5v14M4 9h4M4 15h4M16 9h4M16 15h4" />,
  groups: (
    <>
      <Circle cx={9} cy={8} r={3} />
      <Circle cx={17} cy={9} r={2.5} />
      <Path d="M3 19c0-3 3-5 6-5s6 2 6 5M15 14c3 0 6 1.5 6 4.5" />
    </>
  ),
  chats: <Path d="M4 5h16v11H10l-4 3.5V16H4z" />,
  friends: <Path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  profile: (
    <>
      <Circle cx={12} cy={8} r={4} />
      <Path d="M4 20c0-4 4-6 8-6s8 2 8 6" />
    </>
  ),
};
export type TabIconName = keyof typeof TAB_PATHS;

export const TabIcon = ({ name, size = 22, color }: P & { name: TabIconName }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.7} strokeLinejoin="round">
    {TAB_PATHS[name]}
  </Svg>
);

/** Star: filled when on (a theater you starred). */
export const Star = ({ size = 20, color = C.mute, filled }: P & { filled?: boolean }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? color : 'none'} stroke={color} strokeWidth={1.8} strokeLinejoin="round">
    <Path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" />
  </Svg>
);

/** Person with a plus: add friends. */
export const AddPerson = ({ size = 24, color = C.ink }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    <Circle cx={10} cy={8} r={4} />
    <Path d="M3 20c0-3.9 3.1-6 7-6s7 2.1 7 6M19 8v6M16 11h6" />
  </Svg>
);

/** Compose (pencil on a square): start a new message. */
export const Compose = ({ size = 22, color = C.ink }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" />
    <Path d="M17.5 3.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z" />
  </Svg>
);

export const More = ({ size = 18, color = C.mute }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
    <Circle cx={5} cy={12} r={1.8} />
    <Circle cx={12} cy={12} r={1.8} />
    <Circle cx={19} cy={12} r={1.8} />
  </Svg>
);
