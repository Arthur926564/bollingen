import { useState } from "react";
import type { Draft } from "../bindings/Draft";
import { PlanView } from "./PlanView";
import { WeekView } from "./WeekView";

/** Where Plan is: a day, perhaps at one of its blocks, or a week. No date means today. */
interface Place {
  week: boolean;
  date?: string;
  block?: Draft;
}

/** Plan: one day to edit, or its whole week to look at (D67). */
export function PlanPage({
  initialDate,
  initialWeek = false,
  ...day
}: Omit<React.ComponentProps<typeof PlanView>, "initialBlock" | "onWeek"> & {
  initialWeek?: boolean;
}) {
  const [place, setPlace] = useState<Place>({ week: initialWeek, date: initialDate });
  return place.week ? (
    <WeekView
      initialDate={place.date}
      onDay={(date, block) => setPlace({ week: false, date, block })}
    />
  ) : (
    <PlanView
      {...day}
      initialDate={place.date}
      initialBlock={place.block}
      onWeek={(date) => setPlace({ week: true, date })}
    />
  );
}
