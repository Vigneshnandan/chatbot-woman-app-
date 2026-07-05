import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Idempotent seed data:
 *  - RBAC roles (just "user" for MVP, per Phase 3's RBAC scaffolding).
 *  - ~30 daily tips spanning every module, keyed by a stable `slug` so
 *    rerunning this script never creates duplicates.
 *
 * Run with `npm run prisma:seed` (also invoked automatically by
 * `prisma migrate reset`).
 */

const ROLES = ['user'];

const DAILY_TIPS: { slug: string; category: string; content: string }[] = [
  {
    slug: 'hydration-01',
    category: 'water',
    content: 'Start your day with a glass of water before your morning coffee.',
  },
  {
    slug: 'hydration-02',
    category: 'water',
    content:
      "Keep a water bottle within reach — you'll drink more without thinking about it.",
  },
  {
    slug: 'hydration-03',
    category: 'water',
    content:
      'Thirst is a late signal. Sip steadily through the day instead of waiting to feel thirsty.',
  },
  {
    slug: 'hydration-04',
    category: 'water',
    content:
      'Herbal tea and water-rich fruit both count toward your daily hydration goal.',
  },
  {
    slug: 'cycle-01',
    category: 'cycles',
    content:
      'Logging symptoms daily, not just on period days, gives you a fuller picture over time.',
  },
  {
    slug: 'cycle-02',
    category: 'cycles',
    content:
      "Cycle length can vary a few days month to month — that's normal for most people.",
  },
  {
    slug: 'cycle-03',
    category: 'cycles',
    content:
      'Predictions get more accurate the more cycles you log — give it a few months.',
  },
  {
    slug: 'cycle-04',
    category: 'cycles',
    content:
      'Gentle movement can ease cramping for some people — listen to what your body needs.',
  },
  {
    slug: 'mood-01',
    category: 'mood',
    content:
      'A quick daily mood check-in takes ten seconds and builds a surprisingly useful record.',
  },
  {
    slug: 'mood-02',
    category: 'mood',
    content:
      'Mood naturally shifts across your cycle — tracking it can help you notice your own patterns.',
  },
  {
    slug: 'mood-03',
    category: 'mood',
    content:
      "Naming what you're feeling, even in one word, can make it easier to sit with.",
  },
  {
    slug: 'sleep-01',
    category: 'sleep',
    content:
      'A consistent bedtime does more for sleep quality than a few extra minutes of scrolling.',
  },
  {
    slug: 'sleep-02',
    category: 'sleep',
    content:
      'Dimming lights an hour before bed can help your body wind down naturally.',
  },
  {
    slug: 'sleep-03',
    category: 'sleep',
    content:
      'Tracking sleep alongside mood can reveal how much they influence each other.',
  },
  {
    slug: 'journal-01',
    category: 'journal',
    content:
      'Even two or three sentences a day builds a journaling habit that sticks.',
  },
  {
    slug: 'journal-02',
    category: 'journal',
    content:
      "Gratitude entries work best when they're specific — try naming one small good moment.",
  },
  {
    slug: 'diet-01',
    category: 'diet',
    content:
      'Logging meals right after eating is easier to remember than trying to recall it at night.',
  },
  {
    slug: 'diet-02',
    category: 'diet',
    content:
      'Balanced meals with protein and fiber tend to keep energy steadier through the day.',
  },
  {
    slug: 'diet-03',
    category: 'diet',
    content:
      'Weight can fluctuate day to day — look at the weekly trend, not any single reading.',
  },
  {
    slug: 'fitness-01',
    category: 'fitness',
    content:
      'Short walks count. Consistency matters more than intensity for building a habit.',
  },
  {
    slug: 'fitness-02',
    category: 'fitness',
    content:
      'Logging your workouts — even quick ones — helps you see progress you might otherwise miss.',
  },
  {
    slug: 'fitness-03',
    category: 'fitness',
    content:
      'Energy for exercise can shift across your cycle — some phases favor rest over intensity.',
  },
  {
    slug: 'beauty-01',
    category: 'beauty',
    content:
      "A simple two-step routine you'll actually stick to beats a ten-step one you skip.",
  },
  {
    slug: 'beauty-02',
    category: 'beauty',
    content:
      'Set a repurchase reminder before you run out — no more emergency store runs.',
  },
  {
    slug: 'beauty-03',
    category: 'beauty',
    content:
      "Skin and hair needs can shift with hormonal changes — it's not just your routine.",
  },
  {
    slug: 'general-01',
    category: 'general',
    content:
      'Small daily logs add up to insights that a single check-in never could.',
  },
  {
    slug: 'general-02',
    category: 'general',
    content:
      'Your data is yours — export or delete it any time from your account settings.',
  },
  {
    slug: 'general-03',
    category: 'general',
    content:
      'Patterns take time to show up. Be patient with the process, not just the data.',
  },
  {
    slug: 'general-04',
    category: 'general',
    content:
      'This app surfaces patterns, not diagnoses — always check in with a professional for medical advice.',
  },
  {
    slug: 'general-05',
    category: 'general',
    content:
      "Missed a day of logging? Just pick back up — streaks reset, habits don't have to.",
  },
  {
    slug: 'general-06',
    category: 'general',
    content:
      'Setting quiet hours for notifications helps reminders feel helpful, not intrusive.',
  },
];

async function seedRoles(): Promise<void> {
  for (const name of ROLES) {
    await prisma.role.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }
  console.log(`Seeded ${ROLES.length} role(s).`);
}

async function seedDailyTips(): Promise<void> {
  for (const tip of DAILY_TIPS) {
    await prisma.dailyTip.upsert({
      where: { slug: tip.slug },
      update: {
        content: tip.content,
        category: tip.category,
      },
      create: tip,
    });
  }
  console.log(`Seeded ${DAILY_TIPS.length} daily tip(s).`);
}

async function main(): Promise<void> {
  await seedRoles();
  await seedDailyTips();
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
