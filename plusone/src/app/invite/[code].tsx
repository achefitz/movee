import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { BackButton, Button, ErrorView, H1, Loading, Note, Sub } from '../../components/ui';
import { backend, friendlyError } from '../../data';
import { useJoinGroup } from '../../data/hooks';
import { whenLabel } from '../../lib/time';
import { useSignedInAction } from '../../lib/authGate';

/** Opened from a private group's invite link: plusone://invite/<code> */
export default function InviteScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const preview = useQuery({ queryKey: ['invite', code], queryFn: () => backend.previewInvite(code) });
  const join = useJoinGroup();
  const signedIn = useSignedInAction();
  const toast = useToast();

  if (preview.isPending) return <Screen><BackButton /><Loading /></Screen>;
  const p = preview.data;
  if (!p) return <Screen><BackButton /><ErrorView message="This invite link has expired or the group was cancelled." /></Screen>;

  const full = p.memberCount >= p.capacity;
  const onJoin = () => signedIn(() => join.mutate({ id: p.groupId, inviteCode: code }, {
    onSuccess: () => router.replace(`/group/${p.groupId}`),
    onError: (e) => toast(friendlyError(e)),
  }));

  return (
    <Screen>
      <BackButton />
      <Sub style={{ marginTop: 12 }}>{p.hostName} invited you to</Sub>
      <H1>{p.showtime.movie.title}</H1>
      <Sub style={{ marginBottom: 20 }}>{p.showtime.theater.name} · {whenLabel(p.showtime.startsAt, undefined, p.showtime.theater.tz)} · {p.memberCount} of {p.capacity} going</Sub>
      <Button label={full ? 'Group is full' : 'Join private group'} disabled={full} loading={join.isPending} onPress={onJoin} />
      <Note>Groups meet only inside the theater.</Note>
    </Screen>
  );
}
