import { startFrameAgent } from '.';

// Inlined by the proxy as `<script data-ml-origin="…">`: the origin it reports to and takes orders from.
const appOrigin = document.currentScript?.dataset.mlOrigin;
if (appOrigin) startFrameAgent({ appOrigin });
