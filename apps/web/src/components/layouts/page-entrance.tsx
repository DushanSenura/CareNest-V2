'use client';

import { motion } from 'motion/react';
import type { ReactNode } from 'react';

/** Subtle entrance. Not for clinical alerts, which must appear immediately. */
export function PageEntrance({ children }: { children: ReactNode }) {
  return (
    <motion.div
      // Only position animates, so content is readable even before scripts run.
      initial={{ y: 8 }}
      animate={{ y: 0 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  );
}
