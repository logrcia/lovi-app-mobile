import React from 'react';

import { COLORS } from '../theme';
import type { LoviMemory } from '../types';
import { AppModal } from './AppModal';
import { MemoryCommentComposer, MemoryCommentList, useMemoryComments } from './MemoryComments';

interface MemoryCommentsModalProps {
  visible: boolean;
  memory: LoviMemory | null;
  /** Your own comments get no «Denunciar». */
  currentUserId: string;
  onClose: () => void;
  /** Called after a comment is created so the feed can bump the card count locally. */
  onCommentCreated?: (memoryId: string) => void;
}

/** Comments sheet for one memory, loaded the first time the sheet opens. */
export const MemoryCommentsModal: React.FC<MemoryCommentsModalProps> = ({
  visible,
  memory,
  currentUserId,
  onClose,
  onCommentCreated,
}) => {
  const state = useMemoryComments({
    memoryId: memory?.id ?? null,
    active: visible,
    currentUserId,
    onCommentCreated,
  });

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      eyebrow="recuerdos"
      title="Comentarios"
      description={memory ? `En «${memory.title}»` : undefined}
      accent={COLORS.butter}
      footer={<MemoryCommentComposer state={state} />}
    >
      <MemoryCommentList state={state} scrollable />
    </AppModal>
  );
};
