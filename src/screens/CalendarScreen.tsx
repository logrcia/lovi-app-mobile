import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';

import { AddCareEventModal, type CareEventKind } from '../components/AddCareEventModal';
import { AppointmentFormModal } from '../components/AppointmentFormModal';
import { Sticker } from '../components/Sticker';
import { VaccineFormModal } from '../components/VaccineFormModal';
import type { AppointmentDraft, VaccineDraft } from '../lib/repositories/care';
import {
  alpha,
  CARD_SURFACE,
  COLORS,
  DOCK_CLEARANCE,
  FONTS,
  INK_WASH,
  RADIUS,
  SCREEN_PADDING,
} from '../theme';
import type { Appointment, CalendarEvent, Pet, Vaccine } from '../types';

interface CalendarScreenProps {
  /** Every pet the signed-in owner has; the agenda merges all of their events. */
  pets: Pet[];
  events: CalendarEvent[];
  /** Looked up by id to edit the vaccine or turno behind an event. */
  vaccines: Vaccine[];
  appointments: Appointment[];
  onSaveVaccine: (draft: VaccineDraft, vaccineId: string | null) => Promise<void>;
  onDeleteVaccine: (vaccineId: string) => Promise<void>;
  onSaveAppointment: (draft: AppointmentDraft, appointmentId: string | null) => Promise<void>;
  onDeleteAppointment: (appointmentId: string) => Promise<void>;
}

/** Which form is open, and with what. */
type FormState =
  | { kind: 'vacuna'; vaccine: Vaccine | null; petId?: string; date?: string }
  | { kind: 'turno'; appointment: Appointment | null; petId?: string; date?: string };

/** iOS cannot present a modal while another one is closing; this lets the first one go. */
const MODAL_SWAP_DELAY_MS = 350;

type MonthCursor = { year: number; month: number };

type EventVisual = {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  iconColor: string;
  background: string;
  pillBackground: string;
  pillColor: string;
  label: string;
};

const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const;

interface Today {
  year: number;
  /** Zero-based, like `Date.getMonth()`. */
  month: number;
  day: number;
}

const readToday = (): Today => {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
};

/**
 * Today as the device sees it. Re-read on an interval so a session left open across midnight
 * moves the highlight and the "go to today" target instead of freezing on the mount date.
 */
const useToday = (): Today => {
  const [today, setToday] = React.useState(readToday);

  React.useEffect(() => {
    const refresh = () => {
      const next = readToday();
      setToday((previous) =>
        previous.year === next.year && previous.month === next.month && previous.day === next.day
          ? previous
          : next
      );
    };

    refresh();
    const interval = setInterval(refresh, 60_000);
    return () => clearInterval(interval);
  }, []);

  return today;
};

const CELL_HEIGHT = 42;
const CELL_GAP = 6;

const EVENT_VISUALS: Record<CalendarEvent['type'], EventVisual> = {
  turno: {
    icon: 'medkit',
    iconColor: COLORS.parchment,
    background: COLORS.fucsia,
    pillBackground: alpha(COLORS.fucsia, 0.15),
    pillColor: COLORS.fucsia,
    label: 'Turno',
  },
  vacuna: {
    icon: 'medical',
    iconColor: COLORS.ink,
    background: COLORS.orange,
    pillBackground: alpha(COLORS.orange, 0.25),
    pillColor: COLORS.ink,
    label: 'Vacuna',
  },
  recuerdo: {
    icon: 'book',
    iconColor: COLORS.ink,
    background: COLORS.butter,
    pillBackground: alpha(COLORS.butter, 0.4),
    pillColor: COLORS.ink,
    label: 'Recuerdo',
  },
  cumple: {
    icon: 'gift',
    iconColor: COLORS.ink,
    background: COLORS.butter,
    pillBackground: alpha(COLORS.butter, 0.4),
    pillColor: COLORS.ink,
    label: 'Cumple',
  },
};

const pad = (value: number) => String(value).padStart(2, '0');

/** Local YYYY-MM-DD key — never built through toISOString so timezones cannot shift the day. */
const toDateKey = (year: number, month: number, day: number) =>
  `${year}-${pad(month + 1)}-${pad(day)}`;

const getDaysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();

/** Monday-first offset: JS returns 0=Sunday, we rotate so 0=Monday. */
const getMondayFirstOffset = (year: number, month: number) =>
  (new Date(year, month, 1).getDay() + 6) % 7;

const buildWeeks = (year: number, month: number): (number | null)[][] => {
  const offset = getMondayFirstOffset(year, month);
  const totalDays = getDaysInMonth(year, month);
  const cells: (number | null)[] = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: totalDays }, (_, index) => index + 1),
  ];

  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  const weeks: (number | null)[][] = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }
  return weeks;
};

export const CalendarScreen: React.FC<CalendarScreenProps> = ({
  pets,
  events,
  vaccines,
  appointments,
  onSaveVaccine,
  onDeleteVaccine,
  onSaveAppointment,
  onDeleteAppointment,
}) => {
  const today = useToday();
  const [chooser, setChooser] = React.useState<{ date?: string } | null>(null);
  const [form, setForm] = React.useState<FormState | null>(null);

  const openChooser = (date?: string) => setChooser({ date });

  const continueFromChooser = (kind: CareEventKind, petId: string) => {
    const date = chooser?.date;
    setChooser(null);
    setTimeout(() => {
      setForm(
        kind === 'vacuna'
          ? { kind, vaccine: null, petId, date }
          : { kind, appointment: null, petId, date }
      );
    }, MODAL_SWAP_DELAY_MS);
  };

  /** Turnos and vacunas open their form to edit or delete; recuerdos and cumples do not. */
  const openEvent = (event: CalendarEvent) => {
    if (event.type === 'turno') {
      const appointment = appointments.find((item) => item.id === event.sourceId);
      if (appointment) setForm({ kind: 'turno', appointment });
    } else if (event.type === 'vacuna') {
      const vaccine = vaccines.find((item) => item.id === event.sourceId);
      if (vaccine) setForm({ kind: 'vacuna', vaccine });
    }
  };
  const [cursor, setCursor] = React.useState<MonthCursor>({
    year: today.year,
    month: today.month,
  });
  const [selectedDay, setSelectedDay] = React.useState(today.day);

  const petNameById = React.useMemo(
    () => new Map(pets.map((pet) => [pet.id, pet.name])),
    [pets]
  );

  // One pet keeps the personal title; the shared agenda needs the family name. Zero pets is a
  // transient state (before the first fetch), not a case worth a sentence of its own.
  const title = React.useMemo(() => {
    if (pets.length === 0) return 'Calendario';
    if (pets.length === 1) return `Calendario de ${pets[0].name}`;
    return 'Calendario de la familia';
  }, [pets]);

  const monthName = MONTH_NAMES[cursor.month];
  const weeks = React.useMemo(
    () => buildWeeks(cursor.year, cursor.month),
    [cursor.year, cursor.month]
  );

  const getEventsForDay = React.useCallback(
    (day: number) => events.filter((event) => event.date === toDateKey(cursor.year, cursor.month, day)),
    [events, cursor.year, cursor.month]
  );

  const selectedEvents = getEventsForDay(selectedDay);

  const isSelectedToday =
    cursor.year === today.year &&
    cursor.month === today.month &&
    selectedDay === today.day;

  const shiftMonth = (delta: number) => {
    const next = new Date(cursor.year, cursor.month + delta, 1);
    const nextYear = next.getFullYear();
    const nextMonth = next.getMonth();
    const nextDays = getDaysInMonth(nextYear, nextMonth);

    setCursor({ year: nextYear, month: nextMonth });
    setSelectedDay((current) => Math.min(current, nextDays));
  };

  const goToToday = () => {
    setCursor({ year: today.year, month: today.month });
    setSelectedDay(today.day);
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerText}>
          <View style={styles.headerBadges}>
            <Sticker variant="navy" rotation="none">
              agenda & salud
            </Sticker>
            <View style={styles.privatePill}>
              <Text style={styles.privatePillText}>Privado del dueño</Text>
            </View>
          </View>
          <Text style={styles.title}>{title}</Text>
        </View>
        {pets.length > 0 ? (
          <Pressable
            onPress={() => openChooser()}
            style={({ pressed }) => [styles.addButton, pressed && styles.pressedFaint]}
            accessibilityRole="button"
            accessibilityLabel="Agregar evento"
          >
            <Ionicons name="add" size={18} color={COLORS.parchment} />
            <Text style={styles.addButtonLabel}>Agregar</Text>
          </Pressable>
        ) : null}
      </View>

      {/* Month navigator + calendar grid */}
      <View style={styles.calendarCard}>
        <View style={styles.monthRow}>
          <Pressable
            onPress={() => shiftMonth(-1)}
            style={({ pressed }) => [styles.monthButton, pressed && styles.monthButtonPressed]}
            accessibilityRole="button"
            accessibilityLabel="Mes anterior"
          >
            <Ionicons name="chevron-back" size={16} color={alpha(COLORS.ink, 0.7)} />
          </Pressable>
          <Text style={styles.monthLabel}>
            {monthName} {cursor.year}
          </Text>
          <Pressable
            onPress={() => shiftMonth(1)}
            style={({ pressed }) => [styles.monthButton, pressed && styles.monthButtonPressed]}
            accessibilityRole="button"
            accessibilityLabel="Mes siguiente"
          >
            <Ionicons name="chevron-forward" size={16} color={alpha(COLORS.ink, 0.7)} />
          </Pressable>
        </View>

        <View style={styles.weekdayRow}>
          {WEEKDAY_LABELS.map((label) => (
            <View key={label} style={styles.weekdaySlot}>
              <Text style={styles.weekdayLabel}>{label}</Text>
            </View>
          ))}
        </View>

        <View style={styles.weeks}>
          {weeks.map((week, weekIndex) => (
            <View key={`week-${weekIndex}`} style={styles.weekRow}>
              {week.map((day, dayIndex) => {
                if (day === null) {
                  return <View key={`empty-${weekIndex}-${dayIndex}`} style={styles.daySlot} />;
                }

                const dayEvents = getEventsForDay(day);
                const hasTurno = dayEvents.some((event) => event.type === 'turno');
                const hasVacuna = dayEvents.some((event) => event.type === 'vacuna');
                const hasRecuerdo = dayEvents.some(
                  (event) => event.type === 'recuerdo' || event.type === 'cumple'
                );
                const hasSplit = hasTurno && hasVacuna;
                const isFilled = hasTurno || hasVacuna;
                const isSelected = selectedDay === day;
                const isToday =
                  cursor.year === today.year && cursor.month === today.month && day === today.day;

                return (
                  <View key={`day-${day}`} style={styles.daySlot}>
                    <Pressable
                      onPress={() => setSelectedDay(day)}
                      style={({ pressed }) => [
                        styles.dayCell,
                        !isFilled && styles.dayCellPlain,
                        hasTurno && !hasSplit && styles.dayCellTurno,
                        hasVacuna && !hasSplit && styles.dayCellVacuna,
                        hasSplit && styles.dayCellSplit,
                        isSelected && styles.dayCellSelected,
                        pressed && (isFilled ? styles.dayCellPressedFilled : styles.dayCellPressedPlain),
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      accessibilityLabel={`${day} de ${monthName}${dayEvents.length > 0 ? `, ${dayEvents.length} eventos` : ''}`}
                    >
                      {hasSplit ? (
                        <LinearGradient
                          colors={[COLORS.fucsia, COLORS.fucsia, COLORS.orange, COLORS.orange]}
                          locations={[0, 0.5, 0.5, 1]}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                          style={styles.splitFill}
                        />
                      ) : null}

                      <Text style={[styles.dayNumber, isFilled && styles.dayNumberFilled]}>
                        {day}
                      </Text>

                      {hasRecuerdo ? <View style={styles.recuerdoDot} /> : null}

                      {isToday && !hasRecuerdo && !hasTurno && !hasVacuna ? (
                        <Text style={styles.todayLabel}>Hoy</Text>
                      ) : null}
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ))}
        </View>

        {/* Legend */}
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: COLORS.fucsia }]} />
            <Text style={styles.legendLabel}>Turno</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: COLORS.orange }]} />
            <Text style={styles.legendLabel}>Vacuna</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: COLORS.butter }]} />
            <Text style={styles.legendLabel}>Recuerdo o cumple</Text>
          </View>
        </View>
      </View>

      {/* Selected day agenda */}
      <View style={styles.eventsSection}>
        <View style={styles.eventsHeader}>
          <View style={styles.eventsHeaderText}>
            <Text style={styles.eventsTitle}>
              Agenda del {selectedDay} de {monthName}
            </Text>
            <Text style={styles.eventsSubtitle}>
              {selectedEvents.length}{' '}
              {selectedEvents.length === 1 ? 'evento agendado' : 'eventos agendados'} para este día
            </Text>
          </View>
          {!isSelectedToday ? (
            <Pressable
              onPress={goToToday}
              style={({ pressed }) => pressed && styles.pressedFaint}
              accessibilityRole="button"
              accessibilityLabel="Volver al día de hoy"
            >
              <Text style={styles.todayLink}>Ir a Hoy ({today.day})</Text>
            </Pressable>
          ) : null}
        </View>

        {pets.length > 0 ? (
          <Pressable
            onPress={() => openChooser(toDateKey(cursor.year, cursor.month, selectedDay))}
            style={({ pressed }) => [styles.addDayButton, pressed && styles.pressedFaint]}
            accessibilityRole="button"
          >
            <Ionicons name="add-circle-outline" size={18} color={COLORS.fucsia} />
            <Text style={styles.addDayLabel}>
              Agregar turno o vacuna el {selectedDay} de {monthName}
            </Text>
          </Pressable>
        ) : null}

        {selectedEvents.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="calendar" size={28} color={alpha(COLORS.ink, 0.3)} />
            <Text style={styles.emptyTitle}>
              No hay turnos ni recuerdos agendados para el {selectedDay} de {monthName}.
            </Text>
            <Text style={styles.emptyHint}>
              Tocá un día del calendario para ver su agenda o agregarle un turno o una vacuna.
            </Text>
          </View>
        ) : (
          <View style={styles.eventList}>
            {selectedEvents.map((event) => {
              const visual = EVENT_VISUALS[event.type];
              const petName = petNameById.get(event.petId);

              const editable = (event.type === 'turno' || event.type === 'vacuna') && !!event.sourceId;

              return (
                <Pressable
                  key={event.id}
                  onPress={() => openEvent(event)}
                  disabled={!editable}
                  style={({ pressed }) => [styles.eventCard, pressed && styles.pressedFaint]}
                  accessibilityRole={editable ? 'button' : undefined}
                  accessibilityHint={editable ? 'Editar o eliminar' : undefined}
                >
                  <View style={styles.eventBody}>
                    <View style={[styles.eventIcon, { backgroundColor: visual.background }]}>
                      <Ionicons name={visual.icon} size={20} color={visual.iconColor} />
                    </View>
                    <View style={styles.eventDetails}>
                      <View style={styles.eventTitleRow}>
                        <Text style={styles.eventTitle}>{event.title}</Text>
                        <View
                          style={[styles.eventTypePill, { backgroundColor: visual.pillBackground }]}
                        >
                          <Text style={[styles.eventTypeText, { color: visual.pillColor }]}>
                            {visual.label}
                          </Text>
                        </View>
                      </View>
                      {petName || event.time || event.description ? (
                        <Text style={styles.eventMeta}>
                          {petName ? <Text style={styles.eventPet}>{petName}</Text> : null}
                          {petName && event.time ? ' · ' : null}
                          {event.time}
                          {(petName || event.time) && event.description ? ' · ' : null}
                          {event.description}
                        </Text>
                      ) : null}
                    </View>
                    {editable ? (
                      <Ionicons name="create-outline" size={16} color={INK_WASH.faint} />
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>

      <AddCareEventModal
        visible={chooser !== null}
        pets={pets}
        date={chooser?.date}
        onClose={() => setChooser(null)}
        onContinue={continueFromChooser}
      />

      <VaccineFormModal
        isOpen={form?.kind === 'vacuna'}
        onClose={() => setForm(null)}
        pets={pets}
        vaccine={form?.kind === 'vacuna' ? form.vaccine : null}
        initialPetId={form?.kind === 'vacuna' ? form.petId : undefined}
        initialDate={form?.kind === 'vacuna' ? form.date : undefined}
        onSave={onSaveVaccine}
        onDelete={onDeleteVaccine}
      />

      <AppointmentFormModal
        isOpen={form?.kind === 'turno'}
        onClose={() => setForm(null)}
        pets={pets}
        appointment={form?.kind === 'turno' ? form.appointment : null}
        initialPetId={form?.kind === 'turno' ? form.petId : undefined}
        initialDate={form?.kind === 'turno' ? form.date : undefined}
        onSave={onSaveAppointment}
        onDelete={onDeleteAppointment}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.fucsia,
  },
  addButtonLabel: {
    fontFamily: FONTS.sans,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.parchment,
  },
  addDayButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: alpha(COLORS.fucsia, 0.4),
    backgroundColor: alpha(COLORS.fucsia, 0.05),
  },
  addDayLabel: {
    fontFamily: FONTS.sans,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.fucsia,
  },
  content: {
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: 12,
    paddingBottom: DOCK_CLEARANCE,
    gap: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: INK_WASH.hairline,
  },
  headerText: {
    flex: 1,
    gap: 4,
  },
  headerBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  privatePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
    backgroundColor: alpha(COLORS.navy, 0.1),
  },
  privatePillText: {
    fontFamily: FONTS.sans,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '600',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: COLORS.navy,
  },
  title: {
    fontFamily: FONTS.serif,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '300',
    letterSpacing: -0.3,
    color: COLORS.ink,
  },
  calendarCard: {
    ...CARD_SURFACE,
    padding: 16,
    gap: 16,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthButton: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthButtonPressed: {
    backgroundColor: COLORS.cream,
  },
  monthLabel: {
    fontFamily: FONTS.serif,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
    color: COLORS.ink,
  },
  weekdayRow: {
    flexDirection: 'row',
    gap: CELL_GAP,
  },
  weekdaySlot: {
    flex: 1,
    alignItems: 'center',
  },
  weekdayLabel: {
    fontFamily: FONTS.sans,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: alpha(COLORS.ink, 0.5),
  },
  weeks: {
    gap: CELL_GAP,
  },
  weekRow: {
    flexDirection: 'row',
    gap: CELL_GAP,
  },
  daySlot: {
    flex: 1,
    height: CELL_HEIGHT,
  },
  dayCell: {
    height: CELL_HEIGHT,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  dayCellPlain: {
    backgroundColor: alpha(COLORS.parchment, 0.6),
  },
  dayCellTurno: {
    backgroundColor: COLORS.fucsia,
  },
  dayCellVacuna: {
    backgroundColor: COLORS.orange,
  },
  dayCellSplit: {
    backgroundColor: COLORS.fucsia,
  },
  dayCellSelected: {
    borderWidth: 2,
    borderColor: COLORS.ink,
    transform: [{ scale: 1.04 }],
    zIndex: 2,
  },
  dayCellPressedPlain: {
    backgroundColor: COLORS.cream,
  },
  dayCellPressedFilled: {
    opacity: 0.85,
  },
  splitFill: {
    ...StyleSheet.absoluteFill,
    borderRadius: RADIUS.md,
  },
  dayNumber: {
    fontFamily: FONTS.sans,
    fontSize: 12,
    lineHeight: 12,
    color: COLORS.ink,
  },
  dayNumberFilled: {
    color: COLORS.parchment,
    fontWeight: '700',
  },
  recuerdoDot: {
    width: 6,
    height: 6,
    borderRadius: RADIUS.pill,
    marginTop: 2,
    backgroundColor: COLORS.butter,
  },
  todayLabel: {
    fontFamily: FONTS.sans,
    fontSize: 7.5,
    lineHeight: 9,
    fontWeight: '700',
    letterSpacing: -0.2,
    textTransform: 'uppercase',
    color: COLORS.fucsia,
    marginTop: 2,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
    columnGap: 16,
    rowGap: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: INK_WASH.hairline,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: RADIUS.pill,
  },
  legendLabel: {
    fontFamily: FONTS.sans,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '500',
    color: alpha(COLORS.ink, 0.75),
  },
  eventsSection: {
    gap: 12,
  },
  eventsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  eventsHeaderText: {
    flex: 1,
    gap: 2,
  },
  eventsTitle: {
    fontFamily: FONTS.serif,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
    color: COLORS.ink,
  },
  eventsSubtitle: {
    fontFamily: FONTS.sans,
    fontSize: 11,
    lineHeight: 16,
    color: alpha(COLORS.ink, 0.55),
  },
  todayLink: {
    fontFamily: FONTS.sans,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
    color: COLORS.fucsia,
  },
  pressedFaint: {
    opacity: 0.6,
  },
  eventList: {
    gap: 10,
  },
  eventCard: {
    ...CARD_SURFACE,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  eventBody: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  eventIcon: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventDetails: {
    flex: 1,
    gap: 2,
  },
  eventTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eventTitle: {
    flexShrink: 1,
    fontFamily: FONTS.serif,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '600',
    color: COLORS.ink,
  },
  eventTypePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  eventTypeText: {
    fontFamily: FONTS.sans,
    fontSize: 9,
    lineHeight: 12,
    fontWeight: '700',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  eventMeta: {
    fontFamily: FONTS.sans,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
    color: alpha(COLORS.ink, 0.6),
  },
  eventPet: {
    color: COLORS.ink,
    fontWeight: '600',
  },
  emptyCard: {
    ...CARD_SURFACE,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontFamily: FONTS.serif,
    fontSize: 13,
    lineHeight: 19,
    fontStyle: 'italic',
    textAlign: 'center',
    color: COLORS.ink,
  },
  emptyHint: {
    fontFamily: FONTS.sans,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    maxWidth: 280,
    color: alpha(COLORS.ink, 0.5),
  },
});
