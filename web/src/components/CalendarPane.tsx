import { useMemo } from "react";
import type { Appointment } from "../../../src/front-desk";
import {
  calendarDays,
  dayAndTime,
  dayWithWeekday,
  daysWithAppointments,
  timeRange,
  type CalendarEntry,
  type Frame,
  type Replay,
} from "../replay";
import { hu } from "../strings";
import { useFollowCurrent } from "./useFollowCurrent";

const DEFAULT_FIRST_HOUR = 8;
const DEFAULT_LAST_HOUR = 17;

function minutes(dateTime: string): number {
  return Number(dateTime.slice(11, 13)) * 60 + Number(dateTime.slice(14, 16));
}

/** The hours the lanes span: the working day, widened if any Appointment lies outside it. */
function hoursOf(replay: Replay): { first: number; last: number } {
  let first = DEFAULT_FIRST_HOUR;
  let last = DEFAULT_LAST_HOUR;
  const all: Appointment[] = [...replay.firstSeen.values(), ...replay.stops.flatMap((stop) => [...stop.calendarAfter.values()])];
  for (const appointment of all) {
    first = Math.min(first, Math.floor(minutes(appointment.start) / 60));
    last = Math.max(last, Math.ceil(minutes(appointment.end) / 60));
  }
  return { first, last };
}

type Bar = { readonly key: string; readonly left: number; readonly width: number; readonly className: string; readonly label: string };

function serviceName(replay: Replay, serviceId: string): string {
  const service = replay.record.company.services.find((candidate) => candidate.id === serviceId);
  return service ? service.name : serviceId;
}

function stateLabels(entry: CalendarEntry): string[] {
  const labels: string[] = [entry.ofThisCustomer ? hu.calendar.thisCustomer : hu.calendar.otherCustomer];
  if (entry.change === "new") labels.push(hu.calendar.new);
  if (entry.change === "moved") labels.push(hu.calendar.moved);
  if (entry.change === "cancelled") labels.push(hu.calendar.cancelled);
  if (entry.change === "unchanged" && !entry.ofThisCustomer) labels.push(hu.calendar.untouched);
  return labels;
}

export function CalendarPane({ replay, frame, active }: { replay: Replay; frame: Frame; active: boolean }) {
  const ref = useFollowCurrent<HTMLDivElement>(`${frame.position}-${active}`);
  const days = useMemo(() => calendarDays(replay), [replay]);
  const busy = useMemo(() => daysWithAppointments(replay), [replay]);
  const hours = useMemo(() => hoursOf(replay), [replay]);
  const span = (hours.last - hours.first) * 60;
  const technicians = replay.record.company.technicians;
  const position = (dateTime: string) => ((minutes(dateTime) - hours.first * 60) / span) * 100;
  const hourTicks = Array.from({ length: hours.last - hours.first + 1 }, (_unused, index) => hours.first + index);
  const anyAppointment = busy.size > 0;

  return (
    <section className="pane pane--calendar" id="pane-calendar" data-active={active} aria-labelledby="h-calendar">
      <h3 className="pane-title" id="h-calendar">
        {hu.panes.calendar}
      </h3>
      <div className="pane-scroll" ref={ref} tabIndex={0} aria-labelledby="h-calendar">
        <ul className="cal-legend" aria-label={hu.calendar.legend}>
          <li>
            <span className="swatch swatch--this" aria-hidden="true" />
            {hu.calendar.thisCustomer}
          </li>
          <li>
            <span className="swatch swatch--other" aria-hidden="true" />
            {hu.calendar.otherCustomer}
          </li>
          <li>
            <span className="swatch swatch--cancelled" aria-hidden="true" />
            {hu.calendar.cancelled}
          </li>
          <li>
            <span className="swatch swatch--ghost" aria-hidden="true" />
            {hu.calendar.ghostLegend}
          </li>
        </ul>
        {!anyAppointment && <p className="pane-empty">{hu.calendar.nothingBooked}</p>}
        <ol className="days">
          {days.map((day) => {
            if (!busy.has(day)) {
              return (
                <li key={day} className="day day--quiet">
                  <span className="day-name">{dayWithWeekday(day)}</span>
                  <span className="day-none">{hu.calendar.noneThatDay}</span>
                </li>
              );
            }
            const onDay = frame.calendar.filter((entry) => entry.appointment.start.startsWith(day));
            const movedAway = frame.calendar.filter((entry) => entry.movedFrom?.start.startsWith(day));
            return (
              <li key={day} className="day">
                <p className="day-name day-name--busy">{dayWithWeekday(day)}</p>
                <div className="lanes" aria-hidden="true">
                  <div className="lane lane--axis">
                    <span className="lane-name" />
                    <span className="track track--axis">
                      {hourTicks.map((hour) => (
                        <span key={hour} className="tick" style={{ left: `${((hour - hours.first) / (hours.last - hours.first)) * 100}%` }}>
                          {hour}
                        </span>
                      ))}
                    </span>
                  </div>
                  {technicians.map((technician) => {
                    const bars: Bar[] = [
                      ...movedAway
                        .filter((entry) => entry.movedFrom?.technicianId === technician.id)
                        .map((entry) => ({
                          key: `ghost-${entry.appointment.id}`,
                          left: position(entry.movedFrom?.start ?? ""),
                          width: position(entry.movedFrom?.end ?? "") - position(entry.movedFrom?.start ?? ""),
                          className: "bar bar--ghost",
                          label: "",
                        })),
                      ...onDay
                        .filter((entry) => entry.appointment.technicianId === technician.id)
                        .map((entry) => ({
                          key: entry.appointment.id,
                          left: position(entry.appointment.start),
                          width: position(entry.appointment.end) - position(entry.appointment.start),
                          className: [
                            "bar",
                            entry.ofThisCustomer ? "bar--this" : "bar--other",
                            entry.change === "cancelled" ? "bar--cancelled" : "",
                            entry.changedNow ? "bar--now" : "",
                          ].join(" "),
                          label: "",
                        })),
                    ];
                    return (
                      <div className="lane" key={technician.id}>
                        <span className="lane-name">{technician.name}</span>
                        <span className="track">
                          {bars.map((bar) => (
                            <span key={bar.key} className={bar.className} style={{ left: `${bar.left}%`, width: `${bar.width}%` }} />
                          ))}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <ul className="agenda">
                  {onDay.map((entry) => (
                    <li
                      key={entry.appointment.id}
                      className={`agenda-item${entry.ofThisCustomer ? " agenda-item--this" : " agenda-item--other"}${entry.change === "cancelled" ? " agenda-item--cancelled" : ""}`}
                      data-current={entry.changedNow ? "true" : "false"}
                    >
                      <span className="agenda-time">
                        {timeRange(entry.appointment.start.slice(11), entry.appointment.end.slice(11))}
                      </span>
                      <span className="agenda-what">
                        {serviceName(replay, entry.appointment.serviceId)}
                        <span className="agenda-who">
                          {hu.calendar.who(
                            entry.appointment.customer.name,
                            technicians.find((candidate) => candidate.id === entry.appointment.technicianId)?.name ?? entry.appointment.technicianId,
                          )}
                        </span>
                        {entry.movedFrom && (
                          <span className="agenda-who">{hu.calendar.movedFrom(dayAndTime(entry.movedFrom.start))}</span>
                        )}
                      </span>
                      <span className="agenda-tags">
                        {stateLabels(entry).map((label) => (
                          <span key={label} className="tag">
                            {label}
                          </span>
                        ))}
                        {entry.changedNow && <span className="tag tag--now">{hu.calendar.changedNow}</span>}
                      </span>
                    </li>
                  ))}
                  {movedAway
                    .filter((entry) => !entry.appointment.start.startsWith(day))
                    .map((entry) => (
                      <li key={`away-${entry.appointment.id}`} className="agenda-item agenda-item--away">
                        <span className="agenda-time">
                          {timeRange(entry.movedFrom?.start.slice(11) ?? "", entry.movedFrom?.end.slice(11) ?? "")}
                        </span>
                        <span className="agenda-what">
                          {serviceName(replay, entry.appointment.serviceId)}
                          <span className="agenda-who">
                            {hu.calendar.movedTo(dayAndTime(entry.appointment.start))}
                          </span>
                        </span>
                        <span className="agenda-tags">
                          <span className="tag">{hu.calendar.moved}</span>
                        </span>
                      </li>
                    ))}
                  {onDay.length === 0 && movedAway.length === 0 && <li className="agenda-none">{hu.calendar.noneYet}</li>}
                </ul>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
