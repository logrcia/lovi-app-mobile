import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type TextInput,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { LoviCard } from '../components/LoviCard';
import {
  MemoryCommentComposer,
  MemoryCommentList,
  useMemoryComments,
} from '../components/MemoryComments';
import {
  alpha,
  CARD_SURFACE,
  COLORS,
  DOCK_CLEARANCE,
  INK_WASH,
  RADIUS,
  SCREEN_PADDING,
  SHADOWS,
  TEXT,
} from '../theme';
import type { LoviMemory, Pet } from '../types';

interface MemoryDetailScreenProps {
  /** `null` when the memory is gone (deleted, or no longer loaded). */
  memory: LoviMemory | null;
  pet: Pet | null;
  currentUserId: string;
  onBack: () => void;
  onSelectPet: (petId: string) => void;
  onFollowToggle: (petId: string) => void;
  onDelete: (memory: LoviMemory) => void;
  onLikeToggle: (memory: LoviMemory) => void;
  onCommentCreated: (memoryId: string) => void;
}

/** One memory on its own: the card with its likes, and its comments under it. */
export const MemoryDetailScreen: React.FC<MemoryDetailScreenProps> = ({
  memory,
  pet,
  currentUserId,
  onBack,
  onSelectPet,
  onFollowToggle,
  onDelete,
  onLikeToggle,
  onCommentCreated,
}) => {
  const comments = useMemoryComments({
    memoryId: memory?.id ?? null,
    active: memory !== null,
    currentUserId,
    onCommentCreated,
  });
  const inputRef = React.useRef<React.ComponentRef<typeof TextInput>>(null);

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Pinned header */}
      <View style={styles.header}>
        <Pressable
          onPress={onBack}
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Volver al calendario"
          hitSlop={6}
        >
          <Ionicons name="arrow-back" size={20} color={COLORS.ink} />
        </Pressable>
        <Text style={styles.title}>Recuerdo</Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {memory && pet ? (
          <>
            <LoviCard
              memory={memory}
              pet={pet}
              onPetClick={onSelectPet}
              onFollowToggle={onFollowToggle}
              onDelete={onDelete}
              onOpenComments={() => inputRef.current?.focus()}
              onLikeToggle={onLikeToggle}
            />

            <View style={styles.commentsCard}>
              <Text style={styles.sectionTitle}>
                Comentarios{memory.commentsCount > 0 ? ` · ${memory.commentsCount}` : ''}
              </Text>
              <MemoryCommentList state={comments} />
              <MemoryCommentComposer state={comments} inputRef={inputRef} />
            </View>
          </>
        ) : (
          <View style={styles.goneCard}>
            <Ionicons name="images-outline" size={28} color={alpha(COLORS.ink, 0.3)} />
            <Text style={styles.goneTitle}>Este recuerdo ya no está</Text>
            <Text style={styles.goneCopy}>Puede que lo hayan eliminado.</Text>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.cream,
  },
  pressed: {
    opacity: 0.7,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: COLORS.cream,
    borderBottomWidth: 1,
    borderBottomColor: INK_WASH.hairline,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.parchment,
    ...SHADOWS.soft,
  },
  title: {
    ...TEXT.headline,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: 16,
    paddingBottom: DOCK_CLEARANCE,
    gap: 16,
  },
  commentsCard: {
    ...CARD_SURFACE,
    borderRadius: RADIUS.xxl,
    padding: 16,
    gap: 12,
  },
  sectionTitle: {
    ...TEXT.subtitle,
    fontSize: 16,
    lineHeight: 21,
  },
  goneCard: {
    ...CARD_SURFACE,
    borderRadius: RADIUS.xxl,
    alignItems: 'center',
    gap: 6,
    padding: 24,
    marginTop: 16,
  },
  goneTitle: {
    ...TEXT.subtitle,
    textAlign: 'center',
  },
  goneCopy: {
    ...TEXT.small,
    textAlign: 'center',
  },
});
