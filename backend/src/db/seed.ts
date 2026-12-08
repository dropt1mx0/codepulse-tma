import 'dotenv/config';
import { pool } from '../db.js';
import { PYTHON_LESSONS } from './seed/pythonLessons.js';
import { JS_LESSONS } from './seed/jsLessons.js';
import { CPP_LESSONS } from './seed/cppLessons.js';
import { RUST_LESSONS } from './seed/rustLessons.js';

const LANGUAGES = [
  {
    id: 'python',
    title: 'Python',
    description: 'Python 3.11+ в браузере через Pyodide WebAssembly',
    accentColor: '#2563EB',
    executionMode: 'client_wasm',
    sortOrder: 1,
  },
  {
    id: 'javascript',
    title: 'JavaScript',
    description: 'JavaScript ES2023+ в изолированном Web Worker',
    accentColor: '#D97706',
    executionMode: 'client_wasm',
    sortOrder: 2,
  },
  {
    id: 'cpp',
    title: 'C++',
    description: 'C++20 со строгой типизацией через песочницу Piston',
    accentColor: '#059669',
    executionMode: 'server_sandbox',
    sortOrder: 3,
  },
  {
    id: 'rust',
    title: 'Rust',
    description: 'Rust 1.75+ и безопасность памяти через песочницу Piston',
    accentColor: '#DC2626',
    executionMode: 'server_sandbox',
    sortOrder: 4,
  },
] as const;

export async function seedDatabase(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const lang of LANGUAGES) {
      await client.query(
        `INSERT INTO languages (id, title, description, accent_color, execution_mode, sort_order, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           description = EXCLUDED.description,
           accent_color = EXCLUDED.accent_color,
           execution_mode = EXCLUDED.execution_mode,
           sort_order = EXCLUDED.sort_order,
           is_active = TRUE`,
        [
          lang.id,
          lang.title,
          lang.description,
          lang.accentColor,
          lang.executionMode,
          lang.sortOrder,
        ],
      );
    }

    const allLessons = [
      ...PYTHON_LESSONS,
      ...JS_LESSONS,
      ...CPP_LESSONS,
      ...RUST_LESSONS,
    ];

    for (const lesson of allLessons) {
      await client.query(
        `INSERT INTO lessons (
           id, language_id, module_index, module_title, lesson_index,
           title, xp_reward, gems_reward, estimated_minutes, content
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
         ON CONFLICT (id) DO UPDATE SET
           language_id = EXCLUDED.language_id,
           module_index = EXCLUDED.module_index,
           module_title = EXCLUDED.module_title,
           lesson_index = EXCLUDED.lesson_index,
           title = EXCLUDED.title,
           xp_reward = EXCLUDED.xp_reward,
           gems_reward = EXCLUDED.gems_reward,
           estimated_minutes = EXCLUDED.estimated_minutes,
           content = EXCLUDED.content`,
        [
          lesson.id,
          lesson.languageId,
          lesson.moduleIndex,
          lesson.moduleTitle,
          lesson.lessonIndex,
          lesson.title,
          lesson.xpReward,
          lesson.gemsReward,
          lesson.estimatedMinutes,
          JSON.stringify(lesson.content),
        ],
      );
    }

    await client.query('COMMIT');
    console.log(
      `Seeded ${LANGUAGES.length} languages and ${allLessons.length} lessons successfully.`,
    );
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedDatabase()
    .then(() => pool.end())
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
