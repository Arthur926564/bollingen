import { useState } from "react";
import type { Draft } from "../bindings/Draft";
import { PlanView } from "./PlanView";
import { WeekView } from "./WeekView";

/** Where Plan is: a day, perhaps at one of its blocks, or a week. No date means today. */
interface Place {
  /** You came from the other view, whose buttons are gone. */
  switched?: true;
  week: boolean;
  date?: string;
  block?: Draft;
}

/** Plan: one day to edit, or its whole week to look at (D67). */
export function PlanPage({
  initialDate,
  initialWeek = false,
  ...day
}: Omit<React.ComponentProps<typeof PlanView>, "initialBlock" | "onWeek" | "switched"> & {
  initialWeek?: boolean;
}) {
  const [place, setPlace] = useState<Place>({ week: initialWeek, date: initialDate });
  // Here, so that it holds when you look at a day before you export.
  const [hideTitles, setHideTitles] = useState(false);
  return place.week ? (
    <WeekView
      switched={place.switched}
      initialDate={place.date}
      onDay={(date, block) => setPlace({ switched: true, week: false, date, block })}
      hideTitles={hideTitles}
      onHideTitles={setHideTitles}
    />
  ) : (
    <PlanView
      {...day}
      switched={place.switched}
      initialDate={place.date}
      initialBlock={place.block}
      onWeek={(date) => setPlace({ switched: true, week: true, date })}
    />
  );
}
