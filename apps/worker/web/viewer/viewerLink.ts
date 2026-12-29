import { redacts } from '@ext/lib/ops';
import { computed, useSignalEffect } from '@preact/signals';
import { DEMO_ROOM } from '../../shared/demo-room';
import {
  type AgentCommand,
  type DocCommand,
  onFrameMessage,
  proxyFrameOrigin,
  tellFrameAgent,
} from '../../shared/frame-protocol';
import { anchorJob, opAnchorJobs } from '../anchor-jobs';
import { createFrameLink } from '../frame-link';
import { pageUrl, siteComments } from '../projects';
import { deviceAreas, deviceComments, deviceSelections, isStillFrame, opMatchesDevice } from '../viewer-state';

let frameRef: { current: HTMLIFrameElement | null } = { current: null };

export const tellViewerFrame = (command: AgentCommand | DocCommand) =>
  tellFrameAgent({ frame: frameRef.current, command });

/** The viewer's own frame, for pins, shapes and tools: one page on screen at a time, so one link. */
export const viewerLink = createFrameLink({ send: tellViewerFrame });

export const DEMO_QUOTE_JOB = 'demo:quote';
/** The landing's scripted review stands on these words, so they are tracked as any op's anchor is. */
const demoQuoteJob = anchorJob({
  id: DEMO_QUOTE_JOB,
  target: { selector: '#mw-content-text', tag: 'div', offsetX: 0, offsetY: 0 },
  docX: 0,
  docY: 0,
  quote: { exact: DEMO_ROOM.quote, context: { prefix: '', suffix: '' } },
});

const jobs = computed(() => [
  ...(isStillFrame.value ? [demoQuoteJob] : []),
  ...opAnchorJobs({
    comments: deviceComments.value,
    site: siteComments.value.filter((m) => opMatchesDevice(m.op)).map((m) => m.op),
    areas: deviceAreas.value,
    selections: deviceSelections.value,
    redacts: redacts.value,
  }),
]);

export function useViewerLink(ref: { current: HTMLIFrameElement | null }) {
  frameRef = ref;
  useSignalEffect(() =>
    onFrameMessage({
      frames: () => [ref.current],
      origin: proxyFrameOrigin(),
      handler: ({ message }) => viewerLink.receive(message),
    }),
  );
  useSignalEffect(() => viewerLink.setJobs(jobs.value));
  // Without waiting for the next page to speak: one that fails to load never does.
  useSignalEffect(() => {
    pageUrl.value;
    viewerLink.clearPages();
  });
}
