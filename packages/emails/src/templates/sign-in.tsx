import { Action, Fine, Layout, Lead, Title } from '../Layout';
import { PLACEHOLDER, TTL_COPY } from './sign-in.meta';

export default function SignIn() {
  return (
    <Layout preview={`Your sign-in link, good for ${TTL_COPY}`}>
      <Title>Sign in to MarkLayer</Title>
      <Lead>{`Works once. Expires in ${TTL_COPY.replace(' ', '\u00a0')}.`}</Lead>
      <Action href={PLACEHOLDER.link}>Sign in</Action>
      <Fine>Didn’t ask to sign in? Just ignore this email.</Fine>
    </Layout>
  );
}
