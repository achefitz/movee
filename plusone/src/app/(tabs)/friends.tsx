import { Screen } from '../../components/Screen';
import { H1, Sub } from '../../components/ui';

// Not in the v1 spec. Kept as a tab so the navigation matches the prototype.
export default function FriendsScreen() {
  return (
    <Screen tabs>
      <H1>Movie friends</H1>
      <Sub>People you’ve seen a movie with will show up here, so you can invite them straight to a showtime.</Sub>
      <Sub style={{ textAlign: 'center', paddingVertical: 40 }}>No movie friends yet.{'\n'}After your first group, you can add people from it.</Sub>
    </Screen>
  );
}
