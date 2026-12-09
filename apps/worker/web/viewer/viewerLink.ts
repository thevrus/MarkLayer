import { redacts } from '@ext/lib/ops';
import { computed, useSignalEffect } from '@preact/signals';
import { onFrameMessage, proxyFrameOrigin, tellFrameAgent } from '../../shared/frame-protocol';
import { opAnchorJobs } from '../anchor-jobs';
import { createFrameLink } from '../frame-link';
import { siteComments } from '../projects';
import { deviceAreas, deviceComments, deviceSelections, opMatchesDevice } from '../viewer-state';

let frameRef: { current: HTMLIFrameElement | null } = { current: null };

/** The viewer's own frame, for pins, shapes and tools: one page on screen at a time, so one link. */
export const viewerLink = createFrameLink({ send: (command) => tellFrameAgent({ frame: frameRef.current, command }) });

const jobs = computed(() =>
  opAnchorJobs({
    comments: deviceComments.value,
    site: siteComments.value.filter((m) => opMatchesDevice(m.op)).map((m) => m.op),
    areas: deviceAreas.value,
    selections: deviceSelections.value,
    redacts: redacts.value,
  }),
);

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
}
