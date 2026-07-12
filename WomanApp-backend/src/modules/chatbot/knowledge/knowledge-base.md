# WomanApp Knowledge Base (Chatbot RAG Source)

Each ### section below is one retrievable chunk. Keep sections self-contained
(a chunk should make sense read in isolation, since retrieval may return it
without its neighbors) — this is why some facts (e.g. "all data is metric
internally") are repeated across sections rather than referenced by pointer.

Write style: plain, factual, answers-a-real-question. This is what the LLM
will quote/paraphrase from, so keep it accurate to the actual app behavior,
not aspirational.

## Water Tracker

### How water logging works

You can log water intake in preset amounts or a custom amount. Each log is
timestamped in UTC but displayed in your local time. You can delete a
mistaken log at any time. There's no upper limit enforced by the app on a
single log's size beyond basic sanity checks, so always double check unusually
large amounts before confirming — if you meant to type 250ml and typed 2000ml
by mistake, just delete the log and re-add the correct one.

### Daily water goal

Your daily water goal defaults to 2000ml but is fully editable. Progress is
shown as a percentage of your goal for the current local day (a "day" is
based on your profile's timezone setting, not UTC midnight).

### Water streaks and the companion

Logging water builds a daily streak. A visual "companion" progresses through
four stages based on your progress and streak:

seed — starting stage
sprout — reached at 25% of your daily goal OR a 3-day streak
bud — reached at 50% of your daily goal OR a 7-day streak
bloom — reached at 100% of your daily goal OR a 14-day streak

A streak counts consecutive local days with at least one log; missing a day
resets it.

### Water history

You can view your intake history as daily, weekly, or monthly aggregates for
charting trends over time.

## Menstrual Cycle Tracker

### Logging a period

You log a period's start date, optional end date, and flow intensity (light,
medium, heavy, or spotting). You can also log symptoms (like cramps, headache,
bloating, fatigue) for any day, not just period days.

### How predictions work

Predictions for your next period, ovulation day, and fertile window are
calculated from a rolling average of your last several logged cycles (average
cycle length and average period length, both stored on your profile and
refined as you log more cycles). Ovulation is estimated as roughly 14 days
before your next predicted period; the fertile window spans from about 5 days
before ovulation to 1 day after.

### Prediction confidence

Predictions include a confidence level. Confidence starts low with fewer than
2 fully logged cycles and improves as you log more. Every prediction is
labeled as an estimate, not a medical diagnosis — cycles vary naturally and
health conditions can affect regularity, so always mention to a doctor if your
cycle changes significantly or predictions consistently don't match reality.

### Cycle calendar and stats

The calendar view color-codes each day: logged period, predicted period,
fertile window, ovulation day, or none — along with your current cycle day
number and phase (menstrual, follicular, ovulation, or luteal). A stats view
shows your average cycle length and how much it varies cycle to cycle.

## Mood & Sleep

### Logging mood

Mood is logged on a 1-5 scale, once per entry, with optional context. There's
no limit on how many times per day you can log, though typically once a day
is enough to see meaningful trends.

### Logging sleep

Sleep logs capture bedtime and wake time (the app computes duration for you)
plus a 1-5 quality rating. Bedtime and wake time are validated to make sense
relative to each other, so entries always compute a sensible duration even
across midnight.

### Mood and sleep history

Both mood and sleep have chart-ready history views so you can see trends over
time (daily, weekly, or a longer range).

## Journal

### Privacy and locking

Journal entries are private by default and encrypted at rest. You set a PIN
to lock the journal; every read or write requires unlocking with that PIN
first (biometric unlock on mobile does the same thing under the hood). The
unlock is temporary — it doesn't stay unlocked forever, so you may need to
re-enter your PIN after being away from the app for a while.

### What you can do in the journal

Create free-text entries, optionally tag them with a mood, and attach photos.
There's also a structured "gratitude" entry type for three quick gratitude
items. Entries are full-text searchable. Nothing in the journal is shared or
made visible to anyone else in the app — there's no social/sharing feature
for journal content.

## Insights

### What insights are

Insights are simple, non-diagnostic patterns the app notices in your own
logged data over time — for example, a relationship between your mood and
your cycle phase. They only appear once you've logged enough data for a
pattern to be meaningful (a handful of cycles and a few weeks of mood logs,
roughly). Every insight is phrased as an observed pattern in your own data,
never a diagnosis or medical claim, and always comes with a note that it's
not medical advice.

### Why you might not see insights yet

If you're newer to the app or haven't logged consistently, there may not be
enough data yet for a reliable pattern. Insights improve the more you log.

## Fitness Tracker

### Logging exercise

You log exercise manually — activity type, duration, and intensity (low,
medium, high). Estimated calories burned are calculated from standard
activity-intensity tables, so treat calorie estimates as approximate, not
precise medical/nutritional figures.

### Step count

Step count is entered manually, once per day (entering a new value for today
updates today's count rather than creating duplicate entries). There's no
automatic wearable/fitness-tracker sync yet — steps are self-reported.

### Fitness trends

Trends show exercise frequency and estimated calories burned over time so you
can see patterns in your activity.

## Diet & Weight

### Meal logging

Meals are logged manually — name, estimated calories, and optionally
protein/carbs/fat — against a daily calorie goal you set. There's no food
database or barcode scanner; everything is entered by hand, so calorie
figures are only as accurate as what you enter.

### Weight tracking

You can log your weight over time and view a history/trend of it.

### BMI

BMI is calculated from your profile height and your most recent weight log.
Categories follow standard WHO ranges: under 18.5 is "underweight," 18.5 to
under 25 is "normal," 25 to under 30 is "overweight," and 30 and above is
"obese." BMI is explicitly a screening estimate, not a diagnosis — it doesn't
account for muscle mass, body composition, or individual health context, so
it should never be treated as medical guidance on its own. Always frame BMI
answers with this caveat.

## Beauty Care

### Routines

You can create custom skincare or haircare routines made of your own ordered
steps, and log when you complete a routine. Completing routines builds a
streak, the same way water logging does.

### Product repurchase reminders

When you log a product purchase along with an estimated duration (how long
you expect it to last), the app schedules a reminder notification for around
the time you'd be expected to run out, so you can reorder in time.

## Calendar

### Events and predictions together

You can create your own calendar events (with optional recurrence, like a
weekly reminder). Predicted period and ovulation days also show up on the
calendar automatically — these are computed live from your cycle data, not
separately entered events, so they always reflect your latest logged cycles.

### Daily notes

You can attach a free-text note to any specific calendar day, separate from
timed events.

## Notifications

### What you can control

Every notification category (water reminders, period-approaching alerts,
ovulation-window alerts, journal reminders, routine reminders, product
repurchase reminders, and custom event reminders) can be turned on or off
individually, with its own frequency setting.

### Quiet hours

By default, notifications are suppressed during quiet hours (default
10:00 PM to 7:00 AM in your local time), and this is configurable. Quiet
hours apply per notification category based on your preferences.

## Account, Privacy & Data

### Your data belongs to you

You can export a full copy of your data at any time as a JSON file. If you
have a locked journal, the export includes journal entries only if you
provide your journal unlock alongside the export request — otherwise that
section is present but empty in the export.

### Deleting your account

Deleting your account immediately deactivates it and revokes all active
sessions. The actual permanent removal of your data happens after a set
waiting period (currently 30 days) — this window exists in case of accidental
deletion requests, not to retain your data longer than necessary.

### Offline use

The app is designed to work while offline for core logging (water, mood,
period logs) — entries made offline sync automatically once you're back
online, and syncing the same entry twice never creates a duplicate.

### Units

All measurements are stored internally in metric units (milliliters,
kilograms, centimeters) regardless of what unit system you display —
imperial/metric display is just a conversion for how numbers are shown to
you, not how they're stored.

## About This Assistant

### What I can and can't do

I can answer questions about how the app works, help you quickly log things
like water, mood, or symptoms (I'll always ask you to confirm before actually
saving anything), and point you toward relevant parts of the app. I'm an AI
assistant, not a medical professional — I don't diagnose conditions,
recommend medications or dosages, or replace advice from a qualified
healthcare provider. For anything about your health that feels concerning or
urgent, please talk to a doctor or, if it's an emergency, contact emergency
services directly.

### If something seems wrong with a logged amount

If you tell me an amount that seems unusually large or doesn't look like what
you meant to say, I'll ask you to confirm or clarify rather than logging it
automatically — it's easy to mistype units (like saying "litres" when you
meant "milliliters"), and I'd rather double check than log something
inaccurate to your health data.
