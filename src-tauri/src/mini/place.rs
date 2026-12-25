//! Where the mini window goes on Windows, which has no opinion: at the bottom right first, then
//! wherever you left it. Pure: screens in, position out.

use serde::{Deserialize, Serialize};

/// Its size at a zoom of 100 %.
pub const SIZE: (f64, f64) = (320.0, 48.0);

/// In pixels of the whole desktop.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Area {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

#[derive(Debug, Clone)]
pub struct Screen {
    pub name: String,
    /// Without the taskbar.
    pub work: Area,
    /// 1.5 at 150 %.
    pub zoom: f64,
}

/// Where you left it: how far from the nearest corner of which screen, in pixels at 100 %. A
/// corner, so that a taskbar, another resolution or another zoom doesn't move it off its edge.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Place {
    /// The one Bollingen is on, if `None` or no longer there.
    screen: Option<String>,
    right: bool,
    bottom: bool,
    x: f64,
    y: f64,
}

impl Default for Place {
    fn default() -> Self {
        Self {
            screen: None,
            right: true,
            bottom: true,
            x: 16.0,
            y: 16.0,
        }
    }
}

/// Where to put it now: wholly on a screen, whatever `place` says. `here` is the screen
/// Bollingen is on. `None` without a screen.
pub fn spot(place: &Place, screens: &[Screen], here: usize) -> Option<Area> {
    let named = place.screen.as_ref();
    let screen = screens
        .iter()
        .find(|s| Some(&s.name) == named)
        .or_else(|| screens.get(here))
        .or_else(|| screens.first())?;
    let (work, zoom) = (screen.work, screen.zoom);
    let px = |at_100: f64| (at_100 * zoom).round() as i32;
    let (w, h) = (px(SIZE.0), px(SIZE.1));
    let along = |start: i32, room: i32, size: i32, from_end: bool, off: f64| {
        let free = (room - size).max(0);
        let off = px(off).clamp(0, free);
        start + if from_end { free - off } else { off }
    };
    Some(Area {
        x: along(work.x, work.w, w, place.right, place.x),
        y: along(work.y, work.h, h, place.bottom, place.y),
        w,
        h,
    })
}

/// The place it is at, to remember. `None` without a screen.
pub fn place_of(at: Area, screens: &[Screen]) -> Option<Place> {
    let centre = (at.x + at.w / 2, at.y + at.h / 2);
    let away = |s: &&Screen| {
        let out = |c: i32, start: i32, room: i32| {
            i64::from((start - c).max(c - (start + room - 1)).max(0))
        };
        let dx = out(centre.0, s.work.x, s.work.w);
        let dy = out(centre.1, s.work.y, s.work.h);
        dx * dx + dy * dy
    };
    let screen = screens.iter().min_by_key(away)?;
    let work = screen.work;
    let nearest = |at: i32, size: i32, start: i32, room: i32| {
        let before = (at - start).max(0);
        let after = (start + room - at - size).max(0);
        (after < before, f64::from(before.min(after)) / screen.zoom)
    };
    let (right, x) = nearest(at.x, at.w, work.x, work.w);
    let (bottom, y) = nearest(at.y, at.h, work.y, work.h);
    Some(Place {
        screen: Some(screen.name.clone()),
        right,
        bottom,
        x,
        y,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn screen(name: &str, work: (i32, i32, i32, i32), zoom: f64) -> Screen {
        let (x, y, w, h) = work;
        Screen {
            name: name.into(),
            work: Area { x, y, w, h },
            zoom,
        }
    }
    /// A laptop with its taskbar at the bottom, and a larger screen at 150 % to its left.
    fn two() -> Vec<Screen> {
        vec![
            screen("laptop", (0, 0, 1920, 1032), 1.0),
            screen("desk", (-2560, -200, 2560, 1368), 1.5),
        ]
    }
    fn area(x: i32, y: i32, w: i32, h: i32) -> Area {
        Area { x, y, w, h }
    }

    #[test]
    fn first_at_the_bottom_right_of_the_screen_bollingen_is_on() {
        let first = Place::default();
        assert_eq!(
            spot(&first, &two(), 0),
            Some(area(1920 - 320 - 16, 1032 - 48 - 16, 320, 48))
        );
        // Half as large again there, margin too.
        assert_eq!(
            spot(&first, &two(), 1),
            Some(area(-480 - 24, 1168 - 72 - 24, 480, 72))
        );
        assert_eq!(spot(&first, &[], 0), None);
        assert_eq!(spot(&first, &two(), 7), spot(&first, &two(), 0));
    }

    #[test]
    fn it_stays_where_you_left_it() {
        for left in [
            area(700, 300, 320, 48),
            area(0, 0, 320, 48),
            area(1600, 984, 320, 48),
            area(-2000, 100, 480, 72),
            area(-1234, 777, 480, 72),
        ] {
            let place = place_of(left, &two()).unwrap();
            let json = serde_json::to_string(&place).unwrap();
            let read = serde_json::from_str(&json).unwrap();
            assert_eq!(spot(&read, &two(), 0), Some(left), "{json}");
        }
    }

    #[test]
    fn dropped_partly_off_the_screen_it_comes_back_whole() {
        for (dropped, whole) in [
            (area(1800, 1010, 320, 48), area(1600, 984, 320, 48)),
            (area(500, -30, 320, 48), area(500, 0, 320, 48)),
            // Below every screen.
            (area(500, 1500, 320, 48), area(500, 984, 320, 48)),
        ] {
            let place = place_of(dropped, &two()).unwrap();
            assert_eq!(spot(&place, &two(), 1), Some(whole));
        }
    }

    #[test]
    fn a_screen_unplugged_lends_it_to_another_until_it_is_back() {
        let on_desk = area(-1000, 1090, 480, 72);
        let place = place_of(on_desk, &two()).unwrap();
        let lent = spot(&place, &two()[..1], 0).unwrap();
        assert_eq!((lent.w, lent.h), (320, 48));
        assert!(lent.x >= 0 && lent.x + 320 <= 1920 && lent.y + 48 <= 1032);
        assert_eq!(spot(&place, &two(), 0), Some(on_desk));
    }

    #[test]
    fn a_taskbar_or_another_resolution_keeps_it_at_its_corner() {
        let place = place_of(area(1584, 968, 320, 48), &two()).unwrap();
        let taller_bar = [screen("laptop", (0, 0, 1920, 980), 1.0)];
        assert_eq!(spot(&place, &taller_bar, 0), Some(area(1584, 916, 320, 48)));
        let small = [screen("laptop", (0, 0, 1280, 672), 1.0)];
        assert_eq!(spot(&place, &small, 0), Some(area(944, 608, 320, 48)));
        // Smaller than the window: its start shows.
        let tiny = [screen("laptop", (10, 20, 200, 30), 1.0)];
        assert_eq!(spot(&place, &tiny, 0), Some(area(10, 20, 320, 48)));
    }
}
