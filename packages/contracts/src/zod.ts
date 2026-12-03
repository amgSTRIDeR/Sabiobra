import { z } from 'zod';

// Extension pages run under the MV3 CSP, which forbids eval. Without jitless, Zod
// probes `Function('')` on first use and Chrome reports a CSP violation.
z.config({ jitless: true });

export { z };
