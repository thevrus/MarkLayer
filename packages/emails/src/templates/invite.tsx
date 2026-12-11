import { Action, Fine, Layout, Lead, Title } from '../Layout';
import { PLACEHOLDER } from './invite.meta';

export default function Invite() {
  return (
    <Layout preview="Someone marked up a page and shared it with you">
      <Title>You’re invited to an annotation</Title>
      <Lead>Someone marked up a page and shared it with you.</Lead>
      <Action href={PLACEHOLDER.link}>View annotation</Action>
      {/* Unlike the sign-in email, this one can land on someone who never asked for anything. */}
      <Fine>Not expecting this? Just ignore this email.</Fine>
    </Layout>
  );
}
