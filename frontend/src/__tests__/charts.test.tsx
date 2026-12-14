import { describe, expect, it, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

import { MovementClock } from '../components/MovementClock';
import { HeartRateDayChart } from '../components/HeartRateDayChart';
import { DayDetail } from '../components/DayDetail';
import { nepalTimeNow } from '../hooks/useNepalTime';

/** Desktop by default; individual tests opt into the phone width. */
function mockViewport(isPhone: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: isPhone,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  }));
}

const clockProps = {
  hourlySteps: Array.from({ length: 24 }, (_, h) => (h === 8 ? 2400 : h < 6 ? 0 : 150)),
  hourlyHeartRate: Array.from({ length: 24 }, (_, h) => (h < 6 ? 58 : 74)),
  hourlyDistanceKm: Array.from({ length: 24 }, (_, h) => (h === 8 ? 1.8 : 0.1)),
  hourlyActiveCalories: Array.from({ length: 24 }, (_, h) => (h === 8 ? 90 : 5)),
  hourlyState: Array.from({ length: 24 }, (_, h) => (h < 6 ? 'sleep' : h === 8 ? 'walk' : 'rest')),
  totalSteps: 5100,
};

const zones = [
  { name: 'Resting', min_bpm: 0, max_bpm: 76, minutes: 1100 },
  { name: 'Fat burn', min_bpm: 76, max_bpm: 121, minutes: 280 },
  { name: 'Peak', min_bpm: 121, max_bpm: 189, minutes: 60 },
];

const hrProps = {
  hourlyMin: Array.from({ length: 24 }, (_, h) => (h === 18 ? 96 : 58)),
  hourlyMax: Array.from({ length: 24 }, (_, h) => (h === 18 ? 150 : 72)),
  hourlyAvg: Array.from({ length: 24 }, (_, h) => (h === 18 ? 128 : 64)),
  hourlyState: Array.from({ length: 24 }, (_, h) => (h === 18 ? 'workout' : 'rest')),
  zones,
  restingBpm: 58,
};

/** "13" -> "1 PM", matching how the component names an hour. */
function spoken(hour: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12} ${hour < 12 ? 'AM' : 'PM'}`;
}

const navLabel = (c: HTMLElement) => c.querySelector('.clock-nav-label')!.textContent ?? '';

describe('MovementClock, the face', () => {
  beforeEach(() => mockViewport(false));

  it('draws a watch face: bezel, sixty minute ticks, even numerals', () => {
    const { container } = render(<MovementClock {...clockProps} />);
    expect(container.querySelector('.clock-rim')).toBeTruthy();
    // Sixty ticks with twelve long ones is what reads as a watch rather
    // than as a pie chart.
    expect(container.querySelectorAll('.clock-tick-major, .clock-tick-minor')).toHaveLength(60);
    expect(container.querySelectorAll('.clock-tick-major')).toHaveLength(12);
    const numerals = [...container.querySelectorAll('.clock-numeral')].map((n) => n.textContent);
    expect(numerals).toEqual(['12', '2', '4', '6', '8', '10']);
  });

  it('carries all 24 hours on two rings, morning inside and afternoon out', () => {
    const { container } = render(<MovementClock {...clockProps} />);
    expect(container.querySelectorAll('.clock-wedge')).toHaveLength(24);
    const rings = [...container.querySelectorAll('.clock-ring-label')].map((n) => n.textContent);
    expect(rings).toEqual(['PM', 'AM']);
  });

  it('names hours the way a person says them', () => {
    render(<MovementClock {...clockProps} />);
    expect(screen.getByRole('radio', { name: /^8 AM, Walking, 2,400 steps/ })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /^12 AM,/ })).toBeTruthy();
  });

  it('keeps exactly one tab stop, not 24', () => {
    const { container } = render(<MovementClock {...clockProps} />);
    expect(container.querySelectorAll('[role="radio"][tabindex="0"]')).toHaveLength(1);
  });

  it('puts the detail in a row, never inside the dial', () => {
    // The figures once sat in a 140px circle that fits a 99px square and
    // spilled over the wedges.
    const { container } = render(<MovementClock {...clockProps} />);
    expect(container.querySelector('.clock-dial dl')).toBeNull();
    expect(container.querySelectorAll('.clock-detail > div')).toHaveLength(5);
  });

  it('publishes every hour as a table, not only as a graphic', () => {
    render(<MovementClock {...clockProps} />);
    fireEvent.click(screen.getByText(/the numbers/i));
    const table = screen.getByRole('table');
    expect(within(table).getByRole('rowheader', { name: '08:00 (8 AM)' })).toBeTruthy();
    expect(within(table).getAllByRole('row')).toHaveLength(25);
  });

  it('renders bars instead of a watch on a phone', () => {
    mockViewport(true);
    const { container } = render(<MovementClock {...clockProps} />);
    expect(container.querySelector('.clock-dial')).toBeNull();
    expect(container.querySelectorAll('.clock-bar')).toHaveLength(24);
  });
});

describe('MovementClock, navigating time', () => {
  beforeEach(() => mockViewport(false));

  it('steps hour by hour with the on-screen controls', () => {
    const { container } = render(<MovementClock {...clockProps} initialHour={8} />);
    expect(navLabel(container)).toContain('8 AM');

    fireEvent.click(screen.getByLabelText('Next hour'));
    expect(navLabel(container)).toContain('9 AM');

    fireEvent.click(screen.getByLabelText('Previous hour'));
    fireEvent.click(screen.getByLabelText('Previous hour'));
    expect(navLabel(container)).toContain('7 AM');
  });

  it('wraps across midnight, because a day is a cycle', () => {
    const { container } = render(<MovementClock {...clockProps} initialHour={23} />);
    fireEvent.click(screen.getByLabelText('Next hour'));
    expect(navLabel(container)).toContain('12 AM');
  });

  it('moves with the arrow keys', () => {
    render(<MovementClock {...clockProps} initialHour={8} />);
    const eight = screen.getByRole('radio', { name: /^8 AM,/ });
    fireEvent.keyDown(eight, { key: 'ArrowRight' });
    expect(
      screen.getByRole('radio', { name: /^9 AM,/ }).getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('returns to the whole day on demand', () => {
    const { container } = render(<MovementClock {...clockProps} initialHour={8} />);
    fireEvent.click(screen.getByRole('button', { name: 'Whole day' }));
    expect(navLabel(container)).toContain('Whole day');
    expect(container.querySelector('.clock-hand')).toBeNull();
  });
});

describe('MovementClock, following the clock', () => {
  beforeEach(() => mockViewport(false));

  it('runs hour, minute and second hands when live', () => {
    const { container } = render(<MovementClock {...clockProps} live />);
    expect(container.querySelector('.clock-hand-hour')).toBeTruthy();
    expect(container.querySelector('.clock-hand-minute')).toBeTruthy();
    expect(container.querySelector('.clock-hand-second')).toBeTruthy();
  });

  it('shows no hands for a day that has already finished', () => {
    const { container } = render(<MovementClock {...clockProps} />);
    expect(container.querySelector('.clock-hands')).toBeNull();
    expect(screen.queryByText(/NPT/)).toBeNull();
  });

  it('sits on the current Nepal hour and says it is following', () => {
    const { container } = render(<MovementClock {...clockProps} live />);
    expect(navLabel(container)).toContain(spoken(nepalTimeNow().hours));
    expect(container.querySelector('.clock-nav-auto')?.textContent).toBe('now');
    expect(screen.getByText(/^NPT \d{2}:\d{2}:\d{2}$/)).toBeTruthy();
  });

  it('stops following once an hour is chosen, and offers a way back', () => {
    const { container } = render(<MovementClock {...clockProps} live />);
    fireEvent.click(screen.getByLabelText('Next hour'));
    expect(container.querySelector('.clock-nav-auto')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Now' }));
    expect(container.querySelector('.clock-nav-auto')?.textContent).toBe('now');
    expect(navLabel(container)).toContain(spoken(nepalTimeNow().hours));
  });

  it('restores the live hour when the pointer leaves', () => {
    const { container } = render(<MovementClock {...clockProps} live />);
    const other = (nepalTimeNow().hours + 5) % 24;

    fireEvent.mouseEnter(screen.getByRole('radio', { name: new RegExp(`^${spoken(other)},`) }));
    expect(navLabel(container)).toContain(spoken(other));

    // Leaving must not strand the dial wherever the pointer last passed.
    fireEvent.mouseLeave(container.querySelector('.clock-dial')!);
    expect(navLabel(container)).toContain(spoken(nepalTimeNow().hours));
  });
});

describe('HeartRateDayChart', () => {
  beforeEach(() => mockViewport(false));

  it('names the resting rate and the peak before any interaction', () => {
    const { container } = render(<HeartRateDayChart {...hrProps} />);
    const readout = container.querySelector('.hr-day-readout') as HTMLElement;
    expect(within(readout).getByText(/58/)).toBeTruthy();
    expect(within(readout).getByText(/peak 150 at 18:00/i)).toBeTruthy();
  });

  it('draws a range per hour rather than a single averaged line', () => {
    const { container } = render(<HeartRateDayChart {...hrProps} />);
    // A line chart would flatten 96-150 and 58-72 into one path; the point of
    // the range bars is that those two hours look different.
    expect(container.querySelectorAll('.hr-col-range')).toHaveLength(24);
    expect(container.querySelector('polyline')).toBeNull();
  });

  it('reports an hour as a range, not a point value', () => {
    render(<HeartRateDayChart {...hrProps} />);
    expect(
      screen.getByRole('radio', { name: /^18:00, 96 to 150 bpm, average 128, Peak zone/ }),
    ).toBeTruthy();
  });

  it('moves between hours with the arrow keys, like the movement dial', () => {
    render(<HeartRateDayChart {...hrProps} />);
    const first = screen.getByRole('radio', { name: /^00:00/ });
    fireEvent.focus(first);
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(
      screen.getByRole('radio', { name: /^01:00/ }).getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('clears the selection on Escape', () => {
    const { container } = render(<HeartRateDayChart {...hrProps} />);
    const readout = container.querySelector('.hr-day-readout') as HTMLElement;
    const first = screen.getByRole('radio', { name: /^00:00/ });
    fireEvent.focus(first);
    expect(within(readout).getByText('00:00')).toBeTruthy();
    fireEvent.keyDown(first, { key: 'Escape' });
    expect(within(readout).queryByText('00:00')).toBeNull();
  });

  it('summarises time in each zone as its own bar, not a wash behind the data', () => {
    const { container } = render(<HeartRateDayChart {...hrProps} />);
    expect(container.querySelectorAll('.zone-bar-seg')).toHaveLength(3);
    expect(screen.getByText('18h 20m')).toBeTruthy();  // Resting, 1100 minutes
    expect(screen.getByText('1h')).toBeTruthy();       // Peak, 60 minutes
  });

  it('degrades to a message rather than an empty frame', () => {
    render(
      <HeartRateDayChart
        {...hrProps}
        hourlyMin={Array(24).fill(0)}
        hourlyMax={Array(24).fill(0)}
        hourlyAvg={Array(24).fill(0)}
      />,
    );
    expect(screen.getByText(/no heart-rate data/i)).toBeTruthy();
  });
});


describe('DayDetail', () => {
  beforeEach(() => mockViewport(false));

  const summary = {
    hourly_steps: clockProps.hourlySteps,
    hourly_heart_rate: clockProps.hourlyHeartRate,
    hourly_distance_km: clockProps.hourlyDistanceKm,
    hourly_active_calories: clockProps.hourlyActiveCalories,
    hourly_state: clockProps.hourlyState,
    hourly_hr_min: hrProps.hourlyMin,
    hourly_hr_max: hrProps.hourlyMax,
    hr_zones: zones,
    resting_heart_rate: 58,
    steps: clockProps.totalSteps,
  } as never;

  it('opens on the clock, not behind a tab', () => {
    // Defaulting to heart rate once hid the clock entirely until a tab was
    // clicked. A view nobody can find is not a view.
    const { container } = render(<DayDetail summary={summary} isToday={false} />);
    expect(container.querySelector('.clock-dial')).toBeTruthy();
    expect(
      screen.getByRole('tab', { name: 'Movement clock' }).getAttribute('aria-selected'),
    ).toBe('true');
  });

  it('switches to heart rate and back', () => {
    const { container } = render(<DayDetail summary={summary} isToday={false} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Heart rate' }));
    expect(container.querySelector('.clock-dial')).toBeNull();
    expect(container.querySelector('.hr-day-svg')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Movement clock' }));
    expect(container.querySelector('.clock-dial')).toBeTruthy();
  });

  it('carries one legend for both views, not one each', () => {
    const { container } = render(<DayDetail summary={summary} isToday={false} />);
    expect(container.querySelectorAll('.state-legend')).toHaveLength(1);
    fireEvent.click(screen.getByRole('tab', { name: 'Heart rate' }));
    expect(container.querySelectorAll('.state-legend')).toHaveLength(1);
  });
});

describe('Nepal time', () => {
  it('reads the Kathmandu wall clock, not the viewer’s', () => {
    // 2026-06-01T00:00:00Z is 05:45 in Nepal: UTC+05:45, one of the few
    // :45 offsets in use. Derived through Intl rather than by adding 345
    // minutes to UTC by hand.
    const npt = nepalTimeNow(new Date('2026-06-01T00:00:00Z'));
    expect(npt.hours).toBe(5);
    expect(npt.minutes).toBe(45);
    expect(npt.label).toBe('05:45:00');
  });

  it('wraps across midnight in Nepal, not in UTC', () => {
    // 18:20 UTC is already 00:05 the next day in Kathmandu.
    const npt = nepalTimeNow(new Date('2026-06-01T18:20:00Z'));
    expect(npt.hours).toBe(0);
    expect(npt.minutes).toBe(5);
  });

  it('gives a fractional hour that a clock hand can be placed from', () => {
    const npt = nepalTimeNow(new Date('2026-06-01T06:15:00Z')); // 12:00 NPT
    expect(npt.hours).toBe(12);
    expect(npt.fractionalHours).toBeCloseTo(12, 5);
  });
});

