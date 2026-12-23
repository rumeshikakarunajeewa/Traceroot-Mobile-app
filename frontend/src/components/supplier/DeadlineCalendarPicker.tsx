import { MaterialCommunityIcons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface DeadlineCalendarPickerProps {
  value: string;
  onChange: (isoDate: string) => void;
  isDark?: boolean;
  hasError?: boolean;
  placeholder?: string;
  minimumDate?: string;
  maximumDate?: string;
  renderTrigger?: (toggle: () => void, open: boolean) => React.ReactNode;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoDate(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dt = new Date(year, month, day);
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== month ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return dt;
}

function formatReadableDate(iso: string): string {
  const dt = parseIsoDate(iso);
  if (!dt) return iso;
  return dt.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export const DeadlineCalendarPicker: React.FC<DeadlineCalendarPickerProps> = ({
  value,
  onChange,
  isDark = false,
  hasError = false,
  minimumDate,
  maximumDate,
  renderTrigger,
  placeholder = 'Select target harvest date',
}) => {
  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);
  const todayIso = useMemo(() => toIsoDate(today), [today]);

  const minimum = (minimumDate && minimumDate > todayIso && parseIsoDate(minimumDate)) || today;
  const maximum = maximumDate ? parseIsoDate(maximumDate) : null;
  const selected = parseIsoDate(value);
  const initialDate = selected && selected >= minimum && (!maximum || selected <= maximum) ? selected : minimum;
  const [isOpen, setIsOpen] = useState(false);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  const canGoPrevMonth =
    viewYear > minimum.getFullYear() ||
    (viewYear === minimum.getFullYear() && viewMonth > minimum.getMonth());

  const canGoNextMonth = !maximum || new Date(viewYear, viewMonth + 1, 1) <= maximum;

  const handleToggle = () => {
    if (!isOpen) {
      const target = initialDate;
      setViewYear(target.getFullYear());
      setViewMonth(target.getMonth());
    }
    setIsOpen((prev) => !prev);
  };

  const handlePrevMonth = () => {
    if (!canGoPrevMonth) return;
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const offsetDate = (days: number) =>
    new Date(minimum.getFullYear(), minimum.getMonth(), minimum.getDate() + days);

  const applyQuickOffsetDays = (days: number) => {
    const dt = offsetDate(days);
    onChange(toIsoDate(dt));
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
    setIsOpen(false);
  };

  const calendarCells = useMemo(() => {
    const firstDayWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (number | null)[] = [];

    for (let i = 0; i < firstDayWeekday; i += 1) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push(day);
    }
    while (cells.length % 7 !== 0) {
      cells.push(null);
    }
    return cells;
  }, [viewYear, viewMonth]);

  const calendarRows = useMemo(() => {
    const rows: (number | null)[][] = [];
    for (let i = 0; i < calendarCells.length; i += 7) {
      rows.push(calendarCells.slice(i, i + 7));
    }
    return rows;
  }, [calendarCells]);

  return (
    <View>
      {renderTrigger ? renderTrigger(handleToggle, isOpen) : (
        <TouchableOpacity
          activeOpacity={0.82}
          onPress={handleToggle}
          style={[
            styles.trigger,
            isDark && styles.triggerDark,
            hasError && styles.triggerError,
          ]}
        >
          <View style={styles.triggerLeft}>
            <MaterialCommunityIcons
              name="calendar-month-outline"
              size={18}
              color={hasError ? '#DC2626' : isDark ? '#8AB891' : '#3E5E43'}
            />
            <Text
              style={[
                styles.triggerText,
                isDark && styles.triggerTextDark,
                !value && styles.placeholderText,
                !value && isDark && styles.placeholderTextDark,
              ]}
              numberOfLines={1}
            >
              {value ? `${formatReadableDate(value)} (${value})` : placeholder}
            </Text>
          </View>

          <View style={styles.triggerRight}>
            {!!value && (
              <TouchableOpacity
                onPress={() => onChange('')}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <MaterialCommunityIcons
                  name="close-circle"
                  size={16}
                  color={isDark ? '#7E9983' : '#8A998E'}
                />
              </TouchableOpacity>
            )}
            <MaterialCommunityIcons
              name={isOpen ? 'chevron-up' : 'chevron-down'}
              size={20}
              color={isDark ? '#8AB891' : '#586A5A'}
            />
          </View>
        </TouchableOpacity>
      )}

      {isOpen && (
        <View style={[styles.calendarCard, isDark && styles.calendarCardDark]}>
          {/* Quick Presets */}
          <View style={styles.presetsRow}>
            {[
              { label: '+2 Weeks', days: 14 },
              { label: '+1 Month', days: 30 },
              { label: '+3 Months', days: 90 },
            ].filter(({ days }) => !maximum || offsetDate(days) <= maximum).map((preset) => (
              <TouchableOpacity
                key={preset.label}
                activeOpacity={0.8}
                onPress={() => applyQuickOffsetDays(preset.days)}
                style={[styles.presetPill, isDark && styles.presetPillDark]}
              >
                <Text style={[styles.presetText, isDark && styles.presetTextDark]}>
                  {preset.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Month Header */}
          <View style={styles.monthHeader}>
            <TouchableOpacity
              disabled={!canGoPrevMonth}
              onPress={handlePrevMonth}
              style={[
                styles.navBtn,
                isDark && styles.navBtnDark,
                !canGoPrevMonth && styles.navBtnDisabled,
              ]}
            >
              <MaterialCommunityIcons
                name="chevron-left"
                size={18}
                color={isDark ? '#DCE8DE' : '#28402D'}
              />
            </TouchableOpacity>

            <Text style={[styles.monthTitle, isDark && styles.monthTitleDark]}>
              {MONTH_NAMES[viewMonth]} {viewYear}
            </Text>

            <TouchableOpacity
              disabled={!canGoNextMonth}
              onPress={handleNextMonth}
              style={[styles.navBtn, isDark && styles.navBtnDark, !canGoNextMonth && styles.navBtnDisabled]}
            >
              <MaterialCommunityIcons
                name="chevron-right"
                size={18}
                color={isDark ? '#DCE8DE' : '#28402D'}
              />
            </TouchableOpacity>
          </View>

          {/* Weekday Labels */}
          <View style={styles.weekRow}>
            {WEEKDAYS.map((day) => (
              <Text
                key={day}
                style={[styles.weekdayLabel, isDark && styles.weekdayLabelDark]}
              >
                {day}
              </Text>
            ))}
          </View>

          {/* Calendar Grid */}
          {calendarRows.map((row, rowIdx) => (
            <View key={`row-${rowIdx}`} style={styles.daysRow}>
              {row.map((day, colIdx) => {
                if (day === null) {
                  return <View key={`empty-${rowIdx}-${colIdx}`} style={styles.dayCell} />;
                }

                const cellDate = new Date(viewYear, viewMonth, day);
                const cellIso = toIsoDate(cellDate);
                const outOfRange = cellDate < minimum || (maximum !== null && cellDate > maximum);
                const isSelected = value === cellIso;
                const isToday = cellIso === todayIso;

                return (
                  <TouchableOpacity
                    key={cellIso}
                    disabled={outOfRange}
                    activeOpacity={0.78}
                    onPress={() => {
                      onChange(cellIso);
                      setIsOpen(false);
                    }}
                    style={[
                      styles.dayCell,
                      isToday && !isSelected && styles.dayCellToday,
                      isToday && !isSelected && isDark && styles.dayCellTodayDark,
                      isSelected && styles.dayCellSelected,
                      isSelected && isDark && styles.dayCellSelectedDark,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        isDark && styles.dayTextDark,
                        outOfRange && styles.dayTextPast,
                        outOfRange && isDark && styles.dayTextPastDark,
                        isSelected && styles.dayTextSelected,
                      ]}
                    >
                      {day}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  trigger: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D8D3C4',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  triggerDark: {
    backgroundColor: '#1E2F22',
    borderColor: '#36533B',
  },
  triggerError: {
    borderColor: '#DC2626',
  },
  triggerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  triggerText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#162E1D',
  },
  triggerTextDark: {
    color: '#F0F5F1',
  },
  placeholderText: {
    fontWeight: '400',
    color: '#8A998E',
  },
  placeholderTextDark: {
    color: '#7E9983',
  },
  triggerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  calendarCard: {
    marginTop: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D8D3C4',
    borderRadius: 14,
    padding: 12,
  },
  calendarCardDark: {
    backgroundColor: '#19291D',
    borderColor: '#314D37',
  },
  presetsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  presetPill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#F3F1EA',
    borderWidth: 1,
    borderColor: '#DFDAD0',
  },
  presetPillDark: {
    backgroundColor: '#223626',
    borderColor: '#324E38',
  },
  presetText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#2B4430',
  },
  presetTextDark: {
    color: '#A7D8B0',
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  navBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F3F1EA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBtnDark: {
    backgroundColor: '#223626',
  },
  navBtnDisabled: {
    opacity: 0.35,
  },
  monthTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1C3723',
  },
  monthTitleDark: {
    color: '#F0F5F1',
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  weekdayLabel: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '600',
    color: '#6B7E6F',
    paddingVertical: 4,
  },
  weekdayLabelDark: {
    color: '#95A997',
  },
  daysRow: {
    flexDirection: 'row',
  },
  dayCell: {
    flex: 1,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    marginVertical: 1,
  },
  dayCellToday: {
    borderWidth: 1,
    borderColor: '#4D7034',
  },
  dayCellTodayDark: {
    borderColor: '#4ADE80',
  },
  dayCellSelected: {
    backgroundColor: '#1E462C',
  },
  dayCellSelectedDark: {
    backgroundColor: '#2E6D43',
  },
  dayText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1C3723',
  },
  dayTextDark: {
    color: '#E8F5E9',
  },
  dayTextPast: {
    color: '#C0BDB4',
    fontWeight: '400',
  },
  dayTextPastDark: {
    color: '#465B4B',
  },
  dayTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
