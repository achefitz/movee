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
  theaters: <Path d="M3 20h18M5 20V9l7-5 7 5v11M9 20v-6h6v6" />,
  groups: (
    <>
      <Circle cx={9} cy={8} r={3} />
      <Circle cx={17} cy={9} r={2.5} />
      <Path d="M3 19c0-3 3-5 6-5s6 2 6 5M15 14c3 0 6 1.5 6 4.5" />
    </>
  ),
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

export const More = ({ size = 18, color = C.mute }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
    <Circle cx={5} cy={12} r={1.8} />
    <Circle cx={12} cy={12} r={1.8} />
    <Circle cx={19} cy={12} r={1.8} />
  </Svg>
);
