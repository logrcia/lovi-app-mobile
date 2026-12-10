import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddPetModal, type NewPetDraft } from './src/components/AddPetModal';
import { BottomTabBar } from './src/components/BottomTabBar';
import { ConfirmModal } from './src/components/ConfirmModal';
import { MemoryCommentsModal } from './src/components/MemoryCommentsModal';
import { ToastHost } from './src/components/ToastHost';
import { signOut } from './src/lib/auth/actions';
import { useSession } from './src/lib/auth/useSession';
import { showMessage } from './src/lib/feedback';
import { useLoviData } from './src/lib/hooks/useLoviData';
import { useSponsoredAds } from './src/lib/hooks/useSponsoredAds';
import { useUnreadNotifications } from './src/lib/hooks/useUnreadNotifications';
import { fetchAccountRole, type AccountRole } from './src/lib/repositories/accountRole';
import { createAlbum, setMemoryAlbum, type NewAlbumDraft } from './src/lib/repositories/albums';
import {
  createAppointment,
  deleteAppointment,
  updateAppointment,
  type AppointmentDraft,
} from './src/lib/repositories/care';
import { setPetFollowing } from './src/lib/repositories/follows';
import { setMemoryLiked } from './src/lib/repositories/likes';
import {
  appointmentEvent,
  EMPTY_AVATAR,
  toAppointment,
} from './src/lib/repositories/loviData';
import { createMemory, deleteMemory, type NewMemoryDraft } from './src/lib/repositories/memories';
import { createPet, updatePet } from './src/lib/repositories/pets';
import { AuthScreen } from './src/screens/AuthScreen';
import { BusinessPanelScreen } from './src/screens/BusinessPanelScreen';
import { BusinessesScreen } from './src/screens/BusinessesScreen';
import { SuperadminScreen } from './src/screens/SuperadminScreen';
import { NoPetsScreen } from './src/screens/NoPetsScreen';
import { CalendarScreen } from './src/screens/CalendarScreen';
import { CreateMemoryScreen } from './src/screens/CreateMemoryScreen';
import { ExploreScreen } from './src/screens/ExploreScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { syncMyReminders } from './src/lib/repositories/notifications';
import {
  clearLocalReminders,
  ensureNotificationPermission,
  hasNotificationPermission,
  LOCAL_REMINDERS_SUPPORTED,
  syncLocalReminders,
} from './src/lib/reminders/localReminders';
import {
  DEFAULT_REMINDER_SETTINGS,
  fetchReminderSettings,
  saveReminderSettings,
  type ReminderSettings,
} from './src/lib/reminders/settings';
import { MemoryDetailScreen } from './src/screens/MemoryDetailScreen';
import { NotificationsScreen } from './src/screens/NotificationsScreen';
import { PetProfileScreen } from './src/screens/PetProfileScreen';
import { UserProfileScreen } from './src/screens/UserProfileScreen';
import { alpha, COLORS, FONTS, RADIUS, SCREEN_PADDING, TEXT } from './src/theme';
import type {
  Album,
  Appointment,
  CalendarEvent,
  LoviMemory,
  MainTab,
  Pet,
  ScreenType,
  UserProfile,
} from './src/types';

/**
 * How often Explore re-reads the database while it is the active tab. The full dataset is nine
 * queries, so this is deliberately lazy: fast enough that a pet created on another account
 * shows up on its own, slow enough not to hammer Postgres.
 */
const EXPLORE_REFRESH_MS = 30_000;


/** Screens opened from your own profile; the dock keeps "Mi perfil" lit on them. */
const isProfileSubScreen = (screen: ScreenType) =>
  screen === 'businesses' || screen === 'businessPanel' || screen === 'superadmin';

function AppShell({ profileId }: { profileId: string }) {
  const insets = useSafeAreaInsets();

  // Data. Starts empty: nothing is shown until Postgres answers, so a real account never sees
  // sample pets or memories, not even for a frame.
  const [pets, setPets] = useState<Pet[]>([]);
  const [memories, setMemories] = useState<LoviMemory[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);

  // Navigation
  const [screen, setScreen] = useState<ScreenType>('home');
  const [selectedPetId, setSelectedPetId] = useState<string>('');
  /** The profile on screen; `null` means your own. */
  const [viewedUserState, setViewedUser] = useState<UserProfile | null>(null);
  const [userProfileReturn, setUserProfileReturn] = useState<ScreenType>('petProfile');
  const [petProfileReturn, setPetProfileReturn] = useState<MainTab>('home');
  const [isAddPetModalOpen, setIsAddPetModalOpen] = useState(false);
  /** The pet being edited; the same sheet creates when it is `null`. */
  const [petToEdit, setPetToEdit] = useState<Pet | null>(null);
  const [memoryToDelete, setMemoryToDelete] = useState<LoviMemory | null>(null);
  const [isDeletingMemory, setIsDeletingMemory] = useState(false);
  const [commentsMemory, setCommentsMemory] = useState<LoviMemory | null>(null);
  /** The memory open on its own screen, reached from the calendar. */
  const [openMemoryId, setOpenMemoryId] = useState<string | null>(null);
  /** The day the calendar returns to after a memory; cleared once you leave the calendar. */
  const [calendarDate, setCalendarDate] = useState<string | null>(null);

  // ——— Remote data ——————————————————————————————————————————————
  const remote = useLoviData(profileId);
  const unread = useUnreadNotifications(profileId);
  // Ads load the first time the feed is on screen, so the location prompt shows up in context.
  const ads = useSponsoredAds(screen === 'home');
  const [accountRole, setAccountRole] = useState<AccountRole>('user');
  /** The businesses screen opens from the profile or from the business panel. */
  const [businessesReturn, setBusinessesReturn] = useState<'userProfile' | 'businessPanel'>(
    'userProfile'
  );

  // Read at launch and again whenever the profile opens: approving a business turns its owner
  // into a "business" account, and they should see their panel without restarting the app.
  const onProfile = screen === 'userProfile';
  useEffect(() => {
    let cancelled = false;
    void fetchAccountRole().then((role) => {
      if (!cancelled) setAccountRole(role);
    });
    return () => {
      cancelled = true;
    };
  }, [profileId, onProfile]);

  /**
   * The signed-in profile. Screens only render once `remote.data` exists, so this placeholder
   * (built from the session id, with no invented name or bio) never reaches the UI.
   */
  const currentUser: UserProfile = remote.data?.currentUser ?? {
    id: profileId,
    name: '',
    handle: '',
    bio: '',
    avatar: EMPTY_AVATAR,
    location: '',
    joinedDate: '',
  };
  const viewedUser = viewedUserState ?? currentUser;

  useEffect(() => {
    if (remote.status !== 'ready' || !remote.data) return;

    const data = remote.data;
    setPets(data.pets);
    setMemories(data.memories);
    setAlbums(data.albums);
    setAppointments(data.appointments);
    setCalendarEvents(data.calendarEvents);
    // Every write refetches (following a pet, saving a memory…), so this runs while another
    // owner's profile may be open. Only the first load and your own profile take the fresh row;
    // anyone else's profile stays on screen.
    setViewedUser((previous) =>
      previous === null || previous.id === data.currentUser.id ? null : previous
    );
    setSelectedPetId((previous) => {
      if (data.pets.some((pet) => pet.id === previous)) return previous;
      // Never default to a pet you do not own: those belong to Explore, not to "mine".
      return data.pets.find((pet) => pet.isMine)?.id ?? previous;
    });
  }, [remote.status, remote.data]);

  useEffect(() => {
    if (remote.error) {
      console.warn('[lovi] No se pudo leer Supabase:', remote.error);
    }
  }, [remote.error]);

  /**
   * Explore is the discovery surface, so it cannot be a snapshot of whenever the app happened to
   * load: a pet another owner creates has to appear while the screen is open. Refetching on entry
   * makes that instant, and the interval keeps it current without a manual reload.
   */
  const refetchLoviData = remote.refetch;
  useEffect(() => {
    if (screen !== 'explore') return;

    refetchLoviData();
    const interval = setInterval(refetchLoviData, EXPLORE_REFRESH_MS);
    return () => clearInterval(interval);
  }, [screen, refetchLoviData]);

  // Coming back to the feed is when the bell is in view again, so re-count right then instead
  // of waiting for the next tick.
  const refreshUnread = unread.refresh;
  useEffect(() => {
    if (screen === 'home') refreshUnread();
  }, [screen, refreshUnread]);

  const currentPet = useMemo(
    () => pets.find((pet) => pet.id === selectedPetId) ?? pets.find((pet) => pet.isMine),
    [pets, selectedPetId]
  );

  const myPets = useMemo(() => pets.filter((pet) => pet.isMine), [pets]);
  const myPetIds = useMemo(() => new Set(myPets.map((pet) => pet.id)), [myPets]);
  const followingPets = useMemo(() => pets.filter((pet) => pet.isFollowing), [pets]);

  // ——— Reminders ————————————————————————————————————————————————
  const [reminderSettings, setReminderSettings] = useState<ReminderSettings>(
    DEFAULT_REMINDER_SETTINGS
  );

  useEffect(() => {
    let cancelled = false;
    void fetchReminderSettings(profileId).then((settings) => {
      if (!cancelled) setReminderSettings(settings);
    });
    return () => {
      cancelled = true;
    };
  }, [profileId]);

  const myAppointments = useMemo(
    () => appointments.filter((appointment) => myPetIds.has(appointment.petId)),
    [appointments, myPetIds]
  );
  const petNameById = useMemo(() => new Map(myPets.map((pet) => [pet.id, pet.name])), [myPets]);

  /**
   * Every change to the turnos (create, edit, delete, a reload) or to the setting re-syncs:
   * the bell gets the reminders that are close, and the phone's scheduled notifications are
   * rebuilt from scratch. Debounced so a save plus its reconciling reload sync once.
   */
  useEffect(() => {
    if (!remote.data) return;
    const timer = setTimeout(() => {
      void (async () => {
        if (!reminderSettings.enabled) {
          await clearLocalReminders().catch(() => undefined);
          return;
        }
        await syncMyReminders();
        refreshUnread();
        if (!LOCAL_REMINDERS_SUPPORTED) return;
        // Ask for permission the first time there is something to remind, not at launch.
        const allowed =
          (await hasNotificationPermission()) ||
          (myAppointments.some((appointment) => appointment.isUpcoming) &&
            (await ensureNotificationPermission()) === 'granted');
        if (allowed) {
          await syncLocalReminders(myAppointments, petNameById).catch((unknownError: unknown) =>
            console.warn('[lovi] No se pudieron programar los recordatorios:', unknownError)
          );
        }
      })();
    }, 800);
    return () => clearTimeout(timer);
  }, [remote.data, myAppointments, petNameById, reminderSettings.enabled, refreshUnread]);

  const handleChangeReminderSettings = useCallback(
    async (next: ReminderSettings) => {
      const previous = reminderSettings;
      setReminderSettings(next);
      try {
        await saveReminderSettings(profileId, next);
      } catch (unknownError) {
        setReminderSettings(previous);
        showMessage(
          'No pudimos guardar el cambio',
          unknownError instanceof Error ? unknownError.message : 'Probá de nuevo.'
        );
        return;
      }
      if (next.enabled && !previous.enabled && LOCAL_REMINDERS_SUPPORTED) {
        const permission = await ensureNotificationPermission();
        if (permission === 'denied') {
          showMessage(
            'Las notificaciones están bloqueadas',
            'Los recordatorios van a aparecer en la campana. Para recibirlos también en el celular, activá las notificaciones de Lovi en los ajustes del teléfono.'
          );
        }
      }
    },
    [profileId, reminderSettings]
  );

  /**
   * The calendar belongs to the owner: every event whose pet they own, so a second pet's
   * agenda shows up without navigating to that pet first.
   */
  const myCalendarEvents = useMemo(
    () => calendarEvents.filter((event) => myPetIds.has(event.petId)),
    [calendarEvents, myPetIds]
  );

  // The dock reflects where the current screen belongs: a pet profile keeps the tab it was
  // opened from lit, and the composer (reachable from the FAB on any tab) belongs to none.
  // Another owner's profile is not "Mi Perfil" either, so it resolves through the chain:
  // pet profile -> the tab it came from.
  const activeTab: MainTab | null = (() => {
    if (screen === 'createMemory') return null;
    // The inbox is opened from the feed's bell, so the feed stays lit.
    if (screen === 'notifications') return 'home';
    // A memory is opened from the calendar.
    if (screen === 'memoryDetail') return 'calendar';
    // The panel is opened from your own profile.
    if (isProfileSubScreen(screen)) return 'userProfile';
    if (screen === 'petProfile') return petProfileReturn;

    if (screen === 'userProfile' && viewedUser.id !== currentUser.id) {
      if (userProfileReturn === 'petProfile') return petProfileReturn;
      if (userProfileReturn === 'createMemory') return null;
      if (userProfileReturn === 'notifications') return 'home';
      if (userProfileReturn === 'memoryDetail') return 'calendar';
      if (isProfileSubScreen(userProfileReturn)) return 'userProfile';
      return userProfileReturn;
    }

    return screen;
  })();

  // ——— Navigation actions ————————————————————————————————————————
  const openPetProfile = useCallback(
    (petId: string) => {
      // A pet profile is reachable from any tab. Remember the tab it was opened from so the
      // dock highlight and the back arrow both return there instead of guessing "Mi perfil".
      if (screen === 'notifications') {
        setPetProfileReturn('home');
      } else if (screen === 'memoryDetail') {
        setPetProfileReturn('calendar');
      } else if (isProfileSubScreen(screen)) {
        setPetProfileReturn('userProfile');
      } else if (screen !== 'petProfile' && screen !== 'createMemory') {
        setPetProfileReturn(screen);
      }

      setSelectedPetId(petId);
      setScreen('petProfile');
    },
    [screen]
  );

  const openOwnerProfile = useCallback(
    (owner: Pet['owner']) => {
      if (owner.id === currentUser.id) {
        setViewedUser(null);
      } else {
        // The real profile row when it is loaded; otherwise only what the pet card knows,
        // with no invented bio or city.
        const profile = remote.data?.profiles.find((candidate) => candidate.id === owner.id);
        setViewedUser(
          profile ?? {
            id: owner.id,
            name: owner.name,
            handle: owner.handle,
            avatar: owner.avatar,
            bio: '',
            location: '',
            joinedDate: '',
          }
        );
      }
      setUserProfileReturn(screen === 'userProfile' ? 'home' : screen);
      setScreen('userProfile');
    },
    [screen, currentUser.id, remote.data]
  );

  const openOwnProfile = useCallback(() => {
    setViewedUser(null);
    setScreen('userProfile');
  }, []);

  const handleNavigate = useCallback((tab: MainTab) => {
    if (tab === 'userProfile') {
      setViewedUser(null);
    }
    setScreen(tab);
  }, []);

  const openNotifications = useCallback(() => {
    setScreen('notifications');
  }, []);

  /** A comment notification opens that memory's comments; the feed may not hold it any more. */
  const openCommentsById = useCallback(
    (memoryId: string) => {
      const memory = memories.find((candidate) => candidate.id === memoryId);
      if (memory) {
        setCommentsMemory(memory);
      } else {
        showMessage('Ese recuerdo ya no está', 'Puede que lo hayan eliminado.');
      }
    },
    [memories]
  );

  const openMemoryFromCalendar = useCallback((memoryId: string, date: string) => {
    setOpenMemoryId(memoryId);
    setCalendarDate(date);
    setScreen('memoryDetail');
  }, []);

  // The remembered day only applies on the way back from a memory; the dock opens on today.
  useEffect(() => {
    if (screen !== 'calendar' && screen !== 'memoryDetail') setCalendarDate(null);
  }, [screen]);

  const openCreateMemory = useCallback(() => {
    setScreen('createMemory');
  }, []);

  // ——— Mutations ————————————————————————————————————————————————
  const handleFollowToggle = useCallback(
    async (petId: string) => {
      const pet = pets.find((candidate) => candidate.id === petId);
      if (!pet || pet.isMine) return;

      const following = !pet.isFollowing;

      // Optimistic so the button reacts on tap; `refetch` reconciles `followers_count`,
      // which is derived from `pet_follows` and never written by the app.
      setPets((prev) =>
        prev.map((candidate) =>
          candidate.id === petId
            ? {
                ...candidate,
                isFollowing: following,
                followersCount: Math.max(
                  0,
                  candidate.followersCount + (following ? 1 : -1)
                ),
              }
            : candidate
        )
      );

      try {
        await setPetFollowing({ petId, followerId: profileId, following });
      } catch (unknownError) {
        showMessage(
          'No pudimos actualizar el seguimiento',
          unknownError instanceof Error ? unknownError.message : 'Probá de nuevo.'
        );
      } finally {
        remote.refetch();
      }
    },
    [pets, profileId, remote.refetch]
  );

  const handleSaveMemory = useCallback(
    async (draft: NewMemoryDraft) => {
      await createMemory(draft);

      setSelectedPetId(draft.petId);
      setScreen('home');
      remote.refetch();
    },
    [remote.refetch]
  );

  const handleAddPet = useCallback(
    async (draft: NewPetDraft) => {
      const petId = await createPet({
        ownerId: currentUser.id,
        name: draft.name,
        species: draft.species,
        birthday: draft.birthday,
        bio: draft.bio,
        avatar: draft.avatarLocalUri
          ? { uri: draft.avatarLocalUri, mimeType: draft.avatarMimeType ?? null }
          : null,
      });

      // Optimistic row so the profile reacts instantly; `refetch` reconciles it with the
      // real Postgres row (including the public avatar URL) a beat later.
      setPets((prev) => [
        ...prev,
        {
          ...draft,
          id: petId,
          followersCount: 0,
          isMine: true,
          // Creating always picks a file, but the field is optional in the draft so both modes
          // share one type; falling back to the signed-in avatar keeps the row complete.
          avatar: draft.avatar ?? currentUser.avatar,
          owner: {
            id: currentUser.id,
            name: currentUser.name,
            handle: currentUser.handle,
            avatar: currentUser.avatar,
          },
        },
      ]);
      setSelectedPetId(petId);
      setPetProfileReturn('userProfile');
      setScreen('petProfile');
      remote.refetch();
    },
    [currentUser, remote.refetch]
  );

  const handleUpdatePet = useCallback(
    async (draft: NewPetDraft) => {
      const pet = petToEdit;
      if (!pet) return;

      await updatePet({
        petId: pet.id,
        name: draft.name,
        species: draft.species,
        birthday: draft.birthday,
        bio: draft.bio,
        avatar: draft.avatarLocalUri
          ? { uri: draft.avatarLocalUri, mimeType: draft.avatarMimeType ?? null }
          : null,
      });

      // Optimistic row so the profile shows the new data immediately. The avatar only moves when
      // a new file was uploaded: without one the row keeps the URL refetch would return anyway.
      setPets((prev) =>
        prev.map((candidate) =>
          candidate.id === pet.id
            ? {
                ...candidate,
                name: draft.name,
                species: draft.species,
                age: draft.age,
                birthday: draft.birthday,
                bio: draft.bio,
                avatar: draft.avatarLocalUri ? draft.avatar ?? candidate.avatar : candidate.avatar,
              }
            : candidate
        )
      );

      remote.refetch();
    },
    [petToEdit, remote.refetch]
  );

  // Turnos (vaccinations included) are written, then applied to local state from the saved row,
  // so the calendar and the pet profile show the change right away. The refetch only reconciles.
  const handleSaveAppointment = useCallback(
    async (draft: AppointmentDraft, appointmentId: string | null) => {
      const row = appointmentId
        ? await updateAppointment(appointmentId, draft)
        : await createAppointment(draft);
      const saved = toAppointment(row);
      setAppointments((previous) =>
        [...previous.filter((item) => item.id !== saved.id), saved].sort((a, b) =>
          `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)
        )
      );
      setCalendarEvents((previous) => [
        ...previous.filter((event) => event.sourceId !== row.id),
        appointmentEvent(row),
      ]);
      remote.refetch();
    },
    [remote.refetch]
  );

  const handleDeleteAppointment = useCallback(
    async (appointmentId: string) => {
      await deleteAppointment(appointmentId);
      setAppointments((previous) => previous.filter((item) => item.id !== appointmentId));
      setCalendarEvents((previous) =>
        previous.filter((event) => event.sourceId !== appointmentId)
      );
      remote.refetch();
    },
    [remote.refetch]
  );

  const handleCreateAlbum = useCallback(
    async (draft: NewAlbumDraft) => {
      await createAlbum(draft);
      remote.refetch();
    },
    [remote.refetch]
  );

  const handleToggleMemoryInAlbum = useCallback(
    async (memoryId: string, addToAlbum: boolean, albumId: string) => {
      await setMemoryAlbum({ memoryId, albumId: addToAlbum ? albumId : null });
      remote.refetch();
    },
    [remote.refetch]
  );

  const handleRequestDelete = useCallback((memory: LoviMemory) => {
    setMemoryToDelete(memory);
  }, []);

  const handleOpenComments = useCallback((memory: LoviMemory) => {
    setCommentsMemory(memory);
  }, []);

  /**
   * The flip lands in the shared `memories` array, so Home and the pet profile show the same
   * state for the same memory without a refetch. The count moves in the same update, so the
   * label and the number never disagree for a frame. If the write fails, that one memory is
   * reverted to both values it had before the tap and the error is surfaced.
   */
  const handleToggleLike = useCallback(async (memory: LoviMemory) => {
    const previousValue = memory.isLiked;
    const previousCount = memory.likesCount;
    const nextValue = !previousValue;

    setMemories((previous) =>
      previous.map((candidate) =>
        candidate.id === memory.id
          ? {
              ...candidate,
              isLiked: nextValue,
              likesCount: nextValue
                ? candidate.likesCount + 1
                : Math.max(0, candidate.likesCount - 1),
            }
          : candidate
      )
    );

    try {
      await setMemoryLiked(memory.id, nextValue);
    } catch (unknownError) {
      setMemories((previous) =>
        previous.map((candidate) =>
          candidate.id === memory.id
            ? { ...candidate, isLiked: previousValue, likesCount: previousCount }
            : candidate
        )
      );
      showMessage(
        'No pudimos guardar el me gusta',
        unknownError instanceof Error ? unknownError.message : 'Probá de nuevo.'
      );
    }
  }, []);

  /**
   * Deletes through RLS (the delete policy is the real gate; the card only decides whether to
   * show the button). Local state drops the row immediately, so the feed never waits on a
   * refetch that would only re-read what is already removed.
   */
  const handleDeleteMemory = useCallback(async (memory: LoviMemory) => {
    setIsDeletingMemory(true);

    try {
      await deleteMemory(memory.id);
      setMemories((previous) => previous.filter((candidate) => candidate.id !== memory.id));
      setCommentsMemory((current) => (current?.id === memory.id ? null : current));
      setMemoryToDelete(null);
      // Deleted from its own screen: back to the calendar day it was opened from.
      setScreen((current) => (current === 'memoryDetail' ? 'calendar' : current));
    } catch (unknownError) {
      setMemoryToDelete(null);
      showMessage(
        'No pudimos eliminar el recuerdo',
        unknownError instanceof Error ? unknownError.message : 'Probá de nuevo.'
      );
    } finally {
      setIsDeletingMemory(false);
    }
  }, []);

  const handleCommentCreated = useCallback((memoryId: string) => {
    setMemories((previous) =>
      previous.map((memory) =>
        memory.id === memoryId
          ? { ...memory, commentsCount: memory.commentsCount + 1 }
          : memory
      )
    );
  }, []);

  // ——— Screens ——————————————————————————————————————————————————
  const renderHome = () => (
    <HomeScreen
      pets={pets}
      memories={memories}
      currentUserName={remote.data?.currentUser.name}
      unreadNotifications={unread.count}
      onSelectPet={openPetProfile}
      onFollowToggle={handleFollowToggle}
      onOpenCreate={openCreateMemory}
      onOpenNotifications={openNotifications}
      ads={ads}
      onDelete={handleRequestDelete}
      onOpenComments={handleOpenComments}
      onLikeToggle={handleToggleLike}
    />
  );

  const renderScreen = () => {
    // Nothing is drawn from local fixtures: until the first read lands there is a spinner, and
    // if it fails there is a retry instead of an empty or fake feed.
    if (!remote.data) {
      if (remote.status === 'error') {
        return (
          <View style={styles.boot}>
            <Text style={styles.bootTitle}>No pudimos cargar Lovi</Text>
            <Text style={styles.bootCopy}>Revisá tu conexión y probá de nuevo.</Text>
            <Pressable
              onPress={remote.refetch}
              style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={styles.retryLabel}>Reintentar</Text>
            </Pressable>
          </View>
        );
      }

      return (
        <View style={styles.boot}>
          <ActivityIndicator color={COLORS.ink} />
        </View>
      );
    }

    // A brand-new account has no pets yet: those screens have nothing to show and would
    // dereference an undefined pet. Fall back to the feed, which has its own empty state.
    if (screen === 'petProfile' && !currentPet) {
      return <NoPetsScreen onGoToProfile={openOwnProfile} />;
    }

    // The calendar is family-scoped, so owning any pet is enough for it. The composer still
    // needs one it can write to, so it opens on an owned pet even when Explore left someone
    // else's pet selected.
    if ((screen === 'calendar' || screen === 'createMemory') && myPets.length === 0) {
      return <NoPetsScreen onGoToProfile={openOwnProfile} />;
    }

    switch (screen) {
      case 'home':
        return renderHome();

      case 'explore':
        return (
          <ExploreScreen
            pets={pets}
            onSelectPet={openPetProfile}
            onFollowToggle={handleFollowToggle}
          />
        );

      case 'petProfile':
        return (
          <PetProfileScreen
            pet={currentPet!}
            memories={memories}
            albums={albums}
            appointments={appointments}
            onBack={() => setScreen(petProfileReturn)}
            onFollowToggle={handleFollowToggle}
            onEditPet={() => {
              if (!currentPet?.isMine) return;
              setPetToEdit(currentPet ?? null);
            }}
            onOpenCreate={openCreateMemory}
            onOpenCalendar={() => setScreen('calendar')}
            onSelectPet={openPetProfile}
            onOpenOwnerProfile={openOwnerProfile}
            onSaveAppointment={handleSaveAppointment}
            onDeleteAppointment={handleDeleteAppointment}
            onCreateAlbum={handleCreateAlbum}
            onToggleMemoryInAlbum={handleToggleMemoryInAlbum}
            onDelete={handleRequestDelete}
            onOpenComments={handleOpenComments}
            onLikeToggle={handleToggleLike}
          />
        );

      case 'notifications':
        return (
          <NotificationsScreen
            profileId={profileId}
            onBack={() => setScreen('home')}
            onAllRead={unread.clear}
            onOpenCalendar={() => setScreen('calendar')}
            onOpenPet={openPetProfile}
            onOpenActor={(actor) =>
              openOwnerProfile({
                id: actor.id,
                name: actor.name,
                handle: actor.handle,
                // Never fall back to the signed-in avatar: that would show your photo on
                // someone else's profile.
                avatar: actor.avatarUrl ? { uri: actor.avatarUrl } : EMPTY_AVATAR,
              })
            }
            onOpenComments={openCommentsById}
          />
        );

      case 'businesses':
        return (
          <BusinessesScreen
            profileId={profileId}
            onBack={() => {
              if (businessesReturn === 'businessPanel') {
                setScreen('businessPanel');
                return;
              }
              setViewedUser(null);
              setScreen('userProfile');
            }}
          />
        );

      case 'superadmin':
        return (
          <SuperadminScreen
            onBack={() => {
              setViewedUser(null);
              setScreen('userProfile');
            }}
          />
        );

      case 'businessPanel':
        return (
          <BusinessPanelScreen
            profileId={profileId}
            onBack={() => {
              setViewedUser(null);
              setScreen('userProfile');
            }}
            onOpenBusinesses={() => {
              setBusinessesReturn('businessPanel');
              setScreen('businesses');
            }}
          />
        );

      case 'calendar':
        return (
          <CalendarScreen
            pets={myPets}
            events={myCalendarEvents}
            appointments={appointments}
            onSaveAppointment={handleSaveAppointment}
            onDeleteAppointment={handleDeleteAppointment}
            onOpenMemory={openMemoryFromCalendar}
            initialDate={calendarDate ?? undefined}
          />
        );

      case 'memoryDetail': {
        const openMemory = memories.find((memory) => memory.id === openMemoryId) ?? null;
        return (
          <MemoryDetailScreen
            memory={openMemory}
            pet={openMemory ? pets.find((pet) => pet.id === openMemory.petId) ?? null : null}
            currentUserId={profileId}
            onBack={() => setScreen('calendar')}
            onSelectPet={openPetProfile}
            onFollowToggle={handleFollowToggle}
            onDelete={handleRequestDelete}
            onLikeToggle={handleToggleLike}
            onCommentCreated={handleCommentCreated}
          />
        );
      }

      case 'userProfile':
        return (
          <UserProfileScreen
            user={viewedUser}
            pets={pets}
            followingPets={followingPets}
            currentUserId={profileId}
            onSignOut={() => {
              // The next account on this phone must not get this one's reminders.
              void clearLocalReminders().catch(() => undefined);
              signOut().catch((unknownError: unknown) => {
                showMessage(
                  'No pudimos cerrar la sesión',
                  unknownError instanceof Error ? unknownError.message : 'Probá de nuevo.'
                );
              });
            }}
            onSelectPet={openPetProfile}
            onOpenCreate={openCreateMemory}
            onOpenAddPet={() => setIsAddPetModalOpen(true)}
            onFollowToggle={handleFollowToggle}
            onBack={
              viewedUser.id === currentUser.id
                ? undefined
                : () => setScreen(userProfileReturn)
            }
            accountRole={accountRole}
            onOpenBusinesses={() => {
              setBusinessesReturn('userProfile');
              setScreen('businesses');
            }}
            onOpenBusinessPanel={() => setScreen('businessPanel')}
            onOpenSuperadmin={
              accountRole === 'superadmin' ? () => setScreen('superadmin') : undefined
            }
            reminderSettings={reminderSettings}
            onChangeReminderSettings={handleChangeReminderSettings}
          />
        );

      case 'createMemory':
        return (
          <CreateMemoryScreen
            pet={currentPet?.isMine ? currentPet : myPets[0]}
            availablePets={myPets}
            onSave={handleSaveMemory}
            onCancel={() => setScreen('home')}
          />
        );

      default:
        return null;
    }
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" />

      <View style={[styles.content, { paddingTop: insets.top }]}>{renderScreen()}</View>

      <BottomTabBar
        activeTab={activeTab}
        onNavigate={handleNavigate}
        onOpenCreate={openCreateMemory}
      />

      <AddPetModal
        isOpen={isAddPetModalOpen || petToEdit !== null}
        pet={petToEdit}
        onClose={() => {
          setIsAddPetModalOpen(false);
          setPetToEdit(null);
        }}
        onSavePet={petToEdit ? handleUpdatePet : handleAddPet}
      />

      <ConfirmModal
        visible={memoryToDelete !== null}
        title="¿Eliminar este recuerdo?"
        description={
          memoryToDelete
            ? `«${memoryToDelete.title}» va a desaparecer de tu feed para siempre.`
            : undefined
        }
        confirmLabel="Eliminar"
        pending={isDeletingMemory}
        onCancel={() => {
          if (!isDeletingMemory) setMemoryToDelete(null);
        }}
        onConfirm={() => {
          if (memoryToDelete) void handleDeleteMemory(memoryToDelete);
        }}
      />

      <MemoryCommentsModal
        visible={commentsMemory !== null}
        memory={commentsMemory}
        currentUserId={profileId}
        onClose={() => setCommentsMemory(null)}
        onCommentCreated={handleCommentCreated}
      />
    </View>
  );
}

/** Decides whether the login screen or the app shell is mounted. */
function Root() {
  const auth = useSession();

  if (auth.status === 'loading') {
    return (
      <View style={styles.boot}>
        <ActivityIndicator color={COLORS.ink} />
      </View>
    );
  }

  if (!auth.session) return <AuthScreen />;

  return <AppShell profileId={auth.session.user.id} />;
}

/**
 * Native builds mount `Root` straight into the window. The web deploy runs in a desktop
 * browser, so it is framed into a phone-width column instead of stretching to the viewport.
 */
export default function App() {
  const app = (
    <SafeAreaProvider>
      <Root />
    </SafeAreaProvider>
  );

  if (Platform.OS !== 'web') return app;

  return (
    <View style={styles.webViewport}>
      <View style={styles.webFrame}>
        {app}
        <ToastHost />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.cream,
  },
  content: {
    flex: 1,
  },
  boot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: SCREEN_PADDING,
    backgroundColor: COLORS.cream,
  },
  bootTitle: {
    ...TEXT.display,
    fontSize: 26,
    lineHeight: 32,
    textAlign: 'center',
  },
  bootCopy: {
    fontFamily: FONTS.sans,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    color: alpha(COLORS.ink, 0.7),
  },
  retryButton: {
    marginTop: 6,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.fucsia,
  },
  retryLabel: {
    fontFamily: FONTS.sans,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.parchment,
  },
  pressed: {
    opacity: 0.75,
  },
  webViewport: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: alpha(COLORS.ink, 0.12),
  },
  webFrame: {
    flex: 1,
    width: '100%',
    maxWidth: 430,
    overflow: 'hidden',
    backgroundColor: COLORS.cream,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: alpha(COLORS.ink, 0.1),
  },
});
