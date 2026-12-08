import type { LessonContent } from '../../types/lesson.js';

export interface SeedLessonInput {
  id: string;
  languageId: 'python' | 'javascript' | 'cpp' | 'rust';
  moduleIndex: number;
  moduleTitle: string;
  lessonIndex: number;
  title: string;
  xpReward: number;
  gemsReward: number;
  estimatedMinutes: number;
  content: LessonContent;
}

export const PYTHON_LESSONS: SeedLessonInput[] = [
  {
    id: '11111111-1111-4111-8111-111111111101',
    languageId: 'python',
    moduleIndex: 1,
    moduleTitle: 'Базовый синтаксис',
    lessonIndex: 1,
    title: 'Вывод текста на экран',
    xpReward: 15,
    gemsReward: 5,
    estimatedMinutes: 3,
    content: {
      version: 2,
      summary: 'Научись выводить сообщения функцией print() и отличать строки в кавычках от команд.',
      steps: [
        {
          id: 'py1_s1',
          type: 'theory',
          title: 'Команда print() — голос программы',
          body: 'Представь программу как повара на закрытой кухне: пока он не выкрикнет «Заказ готов!», ты не узнаешь результат. В Python команда print() выводит текст на экран. Чтобы Python понял, что перед ним обычный текст (строка), его оборачивают в кавычки.',
          codeExample: 'print("Привет, код!")\nprint(\'Готов учиться!\')',
          codeBreakdown: [
            {
              token: 'print',
              role: 'Встроенная функция',
              explanation: 'Печатает переданное значение в консоль вывода.',
            },
            {
              token: '(',
              role: 'Круглые скобки',
              explanation: 'Внутри скобок передаются данные для функции.',
            },
            {
              token: '"Привет, код!"',
              role: 'Строка (str)',
              explanation: 'Любой текст в двойных или одинарных кавычках.',
            },
          ],
          tip: 'Кавычки должны быть парными: открыл " — закрой тоже ".',
        },
        {
          id: 'py1_s2',
          type: 'quiz',
          prompt: 'Что произойдёт, если забыть кавычки и написать print(Привет)?',
          codeSnippet: 'print(Привет)',
          options: [
            { id: 'a', label: 'На экране появится слово Привет', isCode: false },
            { id: 'b', label: 'Возникнет ошибка NameError — Python решит, что Привет это переменная', isCode: false },
            { id: 'c', label: 'Программа просто ничего не выведет', isCode: false },
          ],
          correctOptionId: 'b',
          explanation: 'Без кавычек слова считаются именами переменных или команд. Так как переменная Привет не создана, Python выдаст ошибку NameError.',
        },
        {
          id: 'py1_s3',
          type: 'tap_to_fill',
          prompt: 'Собери команду, которая выведет строку Python.',
          template: '{{slot_1}}({{slot_2}}Python{{slot_3}})',
          slots: [
            { id: 'slot_1', placeholder: 'функция' },
            { id: 'slot_2', placeholder: 'кавычка' },
            { id: 'slot_3', placeholder: 'кавычка' },
          ],
          tokenBank: [
            { id: 't1', value: 'print', isTrap: false },
            { id: 't2', value: '"', isTrap: false },
            { id: 't3', value: '"', isTrap: false },
            { id: 't4', value: 'echo', isTrap: true },
            { id: 't5', value: 'println!', isTrap: true },
          ],
          solution: {
            slot_1: 'print',
            slot_2: '"',
            slot_3: '"',
          },
          explanation: 'Для вывода в Python используется print() и одинаковые кавычки по краям строки.',
        },
        {
          id: 'py1_s4',
          type: 'bug_fix',
          prompt: 'Исправь ошибку: новичок забыл кавычки вокруг слова Start.',
          bugDescription: 'Без кавычек Start воспринимается как несуществующая переменная.',
          hint: 'Оберни Start в двойные кавычки: "Start".',
          template: 'print({{slot_1}})',
          slots: [{ id: 'slot_1', placeholder: '"Start"', initialValue: 'Start' }],
          constraints: {
            required_tokens: ['Start'],
            message: 'Выведи именно текст Start в кавычках.',
          },
          tests: [
            {
              id: 'py1_s4_t1',
              isHidden: false,
              inputDisplay: 'Запуск программы',
              expectedDisplay: 'Start',
              harnessCode: '__actual__ = __stdout__.strip()\n__expected__ = "Start"',
            },
          ],
        },
        {
          id: 'py1_s5',
          type: 'code_slot',
          prompt: 'Впиши команду вывода так, чтобы программа напечатала: Hello, CodePulse!',
          hint: 'Используй print("Hello, CodePulse!")',
          template: '# Каркас вывода\n{{slot_1}}("Hello, CodePulse!")',
          slots: [{ id: 'slot_1', placeholder: 'print', initialValue: '' }],
          constraints: {
            required_tokens: ['print'],
            message: 'Используй функцию print для вывода строки.',
          },
          tests: [
            {
              id: 'py1_s5_t1',
              isHidden: false,
              inputDisplay: 'Вывод в консоль',
              expectedDisplay: 'Hello, CodePulse!',
              harnessCode: '__actual__ = __stdout__.strip()\n__expected__ = "Hello, CodePulse!"',
            },
          ],
        },
      ],
    },
  },
  {
    id: '11111111-1111-4111-8111-111111111102',
    languageId: 'python',
    moduleIndex: 1,
    moduleTitle: 'Базовый синтаксис',
    lessonIndex: 2,
    title: 'Переменные и типы данных',
    xpReward: 15,
    gemsReward: 5,
    estimatedMinutes: 3,
    content: {
      version: 2,
      summary: 'Научись сохранять числа и строки в переменные и обновлять их значения.',
      steps: [
        {
          id: 'py2_s1',
          type: 'theory',
          title: 'Переменная — ярлык на коробке',
          body: 'Переменная — это подписанная коробка в памяти. Знак = кладёт значение в коробку, а не сравнивает его! В Python тип данных определяется автоматически: целое число (int) пишется без кавычек, а текст (str) — в кавычках.',
          codeExample: 'score = 10\nhero = "Neo"\nscore = 25\nprint(score)',
          codeBreakdown: [
            {
              token: 'score',
              role: 'Имя переменной',
              explanation: 'Удобное название ячейки памяти в стиле snake_case.',
            },
            {
              token: '=',
              role: 'Оператор присваивания',
              explanation: 'Кладёт правое значение в переменную слева.',
            },
            {
              token: '10',
              role: 'Целое число (int)',
              explanation: 'Число без кавычек, с которым можно считать.',
            },
            {
              token: '"Neo"',
              role: 'Строка (str)',
              explanation: 'Текстовый тип данных.',
            },
          ],
          tip: 'Переменную в Python можно перезаписать новым значением в любой момент.',
        },
        {
          id: 'py2_s2',
          type: 'quiz',
          prompt: 'Что выведет этот код после перезаписи переменной?',
          codeSnippet: 'lives = 5\nlives = 3\nprint(lives)',
          options: [
            { id: 'a', label: '5', isCode: true },
            { id: 'b', label: '3', isCode: true },
            { id: 'c', label: '53', isCode: true },
            { id: 'd', label: 'Ошибка дублирования', isCode: false },
          ],
          correctOptionId: 'b',
          explanation: 'Вторая строка перезаписывает значение в переменной lives, поэтому print(lives) выведет 3.',
        },
        {
          id: 'py2_s3',
          type: 'tap_to_fill',
          prompt: 'Создай переменную level со значением 7 и выведи её.',
          template: '{{slot_1}} {{slot_2}} 7\nprint({{slot_3}})',
          slots: [
            { id: 'slot_1', placeholder: 'имя' },
            { id: 'slot_2', placeholder: 'знак' },
            { id: 'slot_3', placeholder: 'переменная' },
          ],
          tokenBank: [
            { id: 't1', value: 'level', isTrap: false },
            { id: 't2', value: '=', isTrap: false },
            { id: 't3', value: 'level', isTrap: false },
            { id: 't4', value: '==', isTrap: true },
            { id: 't5', value: '"level"', isTrap: true },
          ],
          solution: {
            slot_1: 'level',
            slot_2: '=',
            slot_3: 'level',
          },
          explanation: 'Для присваивания нужен одинарный =, а при передаче переменной в print кавычки не ставятся.',
        },
        {
          id: 'py2_s4',
          type: 'bug_fix',
          prompt: 'Исправь ошибку присваивания: вместо == поставь оператор записи значения.',
          bugDescription: 'Двойное равно == проверяет равенство, а не записывает значение в переменную.',
          hint: 'Замени == на =.',
          template: 'xp {{slot_1}} 50\nprint(xp)',
          slots: [{ id: 'slot_1', placeholder: '=', initialValue: '==' }],
          constraints: {
            required_tokens: ['='],
            forbidden_patterns: ['=='],
            message: 'Для создания переменной используй одиночный знак =.',
          },
          tests: [
            {
              id: 'py2_s4_t1',
              isHidden: false,
              inputDisplay: 'xp = 50',
              expectedDisplay: '50',
              harnessCode: '__actual__ = __stdout__.strip()\n__expected__ = "50"',
            },
          ],
        },
        {
          id: 'py2_s5',
          type: 'code_slot',
          prompt: 'Сохрани строку "Python" в переменную lang и выведи её.',
          hint: 'В первый слот впиши "Python", во второй — имя переменной lang.',
          template: 'lang = {{slot_1}}\nprint({{slot_2}})',
          slots: [
            { id: 'slot_1', placeholder: '"Python"', initialValue: '' },
            { id: 'slot_2', placeholder: 'lang', initialValue: '' },
          ],
          constraints: {
            required_tokens: ['Python', 'lang'],
            message: 'Присвой строку "Python" и передай переменную lang в print().',
          },
          tests: [
            {
              id: 'py2_s5_t1',
              isHidden: false,
              inputDisplay: 'Вывод lang',
              expectedDisplay: 'Python',
              harnessCode: '__actual__ = __stdout__.strip()\n__expected__ = "Python"',
            },
          ],
        },
      ],
    },
  },
  {
    id: '11111111-1111-4111-8111-111111111103',
    languageId: 'python',
    moduleIndex: 1,
    moduleTitle: 'Базовый синтаксис',
    lessonIndex: 3,
    title: 'Числа и арифметика',
    xpReward: 20,
    gemsReward: 5,
    estimatedMinutes: 4,
    content: {
      version: 2,
      summary: 'Освой +, -, *, /, целочисленное деление // и пойми разницу между "5" и 5.',
      steps: [
        {
          id: 'py3_s1',
          type: 'theory',
          title: 'Математика в Python и ловушка кавычек',
          body: 'Числа без кавычек складываются математически: 5 + 3 даст 8. А вот строки в кавычках просто склеиваются: "5" + "3" даст "53"! Деление / всегда возвращает дробное число (float), а // отбрасывает дробную часть.',
          codeExample: 'total = 10 + 5\nhalf = 7 // 2\nprint(total, half)',
          codeBreakdown: [
            {
              token: '+',
              role: 'Сложение чисел',
              explanation: 'Складывает числа или склеивает две строки.',
            },
            {
              token: '//',
              role: 'Целочисленное деление',
              explanation: '7 // 2 вернёт 3 (остаток отбрасывается).',
            },
            {
              token: 'print(total, half)',
              role: 'Вывод через запятую',
              explanation: 'Печатает несколько значений через пробел.',
            },
          ],
          tip: 'Для деления без остатка нацело используй //, а для остатка от деления — %.',
        },
        {
          id: 'py3_s2',
          type: 'quiz',
          prompt: 'Что получится в результате выражения "5" + "3"?',
          codeSnippet: 'print("5" + "3")',
          options: [
            { id: 'a', label: '8', isCode: true },
            { id: 'b', label: '"53"', isCode: true },
            { id: 'c', label: 'TypeError', isCode: false },
          ],
          correctOptionId: 'b',
          explanation: 'Обе пятёрка и тройка находятся в кавычках, поэтому это строки. Оператор + склеивает их в "53".',
        },
        {
          id: 'py3_s3',
          type: 'tap_to_fill',
          prompt: 'Посчитай полную стоимость: умножь price на qty и раздели нацело на 2.',
          template: 'half_bill = (price {{slot_1}} qty) {{slot_2}} 2',
          slots: [
            { id: 'slot_1', placeholder: 'умножение' },
            { id: 'slot_2', placeholder: 'целое деление' },
          ],
          tokenBank: [
            { id: 't1', value: '*', isTrap: false },
            { id: 't2', value: '//', isTrap: false },
            { id: 't3', value: '/', isTrap: true },
            { id: 't4', value: 'x', isTrap: true },
          ],
          solution: {
            slot_1: '*',
            slot_2: '//',
          },
          explanation: 'Умножение обозначается *, а целочисленное деление в Python — //.',
        },
        {
          id: 'py3_s4',
          type: 'bug_fix',
          prompt: 'Исправь функцию add_bonus(): сейчас она склеивает строки "5" + "3" вместо сложения чисел.',
          bugDescription: 'Вместо чисел в коде стоят строковые литералы в кавычках.',
          hint: 'Убери кавычки вокруг чисел: a + 5',
          template: 'def add_bonus(a):\n    return {{slot_1}}',
          slots: [{ id: 'slot_1', placeholder: 'a + 5', initialValue: 'str(a) + "5"' }],
          constraints: {
            required_tokens: ['a', '+'],
            required_ast: ['return_statement'],
            message: 'Сложи число a с числом 5 без преобразования в строку.',
          },
          tests: [
            {
              id: 'py3_s4_t1',
              isHidden: false,
              inputDisplay: 'add_bonus(10)',
              expectedDisplay: '15',
              harnessCode: '__actual__ = add_bonus(10)\n__expected__ = 15',
            },
            {
              id: 'py3_s4_t2',
              isHidden: true,
              inputDisplay: 'add_bonus(0)',
              expectedDisplay: '5',
              harnessCode: '__actual__ = add_bonus(0)\n__expected__ = 5',
            },
          ],
        },
        {
          id: 'py3_s5',
          type: 'code_slot',
          prompt: 'Реализуй calc_xp(tasks, bonus), чтобы она возвращала tasks * 10 + bonus.',
          hint: 'Напиши tasks * 10 + bonus в слот.',
          template: 'def calc_xp(tasks, bonus):\n    return {{slot_1}}',
          slots: [{ id: 'slot_1', placeholder: 'tasks * 10 + bonus', initialValue: '' }],
          constraints: {
            required_tokens: ['tasks', '*', 'bonus'],
            required_ast: ['return_statement'],
            message: 'Используй параметры tasks, bonus и умножение *.',
          },
          tests: [
            {
              id: 'py3_s5_t1',
              isHidden: false,
              inputDisplay: 'calc_xp(3, 5)',
              expectedDisplay: '35',
              harnessCode: '__actual__ = calc_xp(3, 5)\n__expected__ = 35',
            },
            {
              id: 'py3_s5_t2',
              isHidden: true,
              inputDisplay: 'calc_xp(0, 7)',
              expectedDisplay: '7',
              harnessCode: '__actual__ = calc_xp(0, 7)\n__expected__ = 7',
            },
          ],
        },
      ],
    },
  },
  {
    id: '11111111-1111-4111-8111-111111111104',
    languageId: 'python',
    moduleIndex: 1,
    moduleTitle: 'Базовый синтаксис',
    lessonIndex: 4,
    title: 'Форматирование и склейка строк',
    xpReward: 20,
    gemsReward: 5,
    estimatedMinutes: 3,
    content: {
      version: 2,
      summary: 'Научись подставлять переменные внутрь текста с помощью f-строк f"{x}".',
      steps: [
        {
          id: 'py4_s1',
          type: 'theory',
          title: 'f-строки — шаблон с окошками',
          body: 'Склеивать текст через + неудобно: числа приходится переводить в str(). Гораздо проще поставить букву f перед кавычкой! Тогда любые фигурные скобки {переменная} внутри строки автоматически заменятся на её значение.',
          codeExample: 'name = "Анна"\nxp = 40\nprint(f"Игрок {name}: {xp} XP")',
          codeBreakdown: [
            {
              token: 'f"',
              role: 'Префикс f-строки',
              explanation: 'Включает подстановку значений внутри { }.',
            },
            {
              token: '{name}',
              role: 'Плейсхолдер',
              explanation: 'Вместо {name} подставится содержимое переменной name.',
            },
            {
              token: '{xp}',
              role: 'Автоматический перевод числа',
              explanation: 'f-строка сама превращает число 40 в текст.',
            },
          ],
          tip: 'Без буквы f перед кавычками Python выведет буквально текст {name}.',
        },
        {
          id: 'py4_s2',
          type: 'quiz',
          prompt: 'Что напечатает print("Привет, {name}") без буквы f?',
          codeSnippet: 'name = "Макс"\nprint("Привет, {name}")',
          options: [
            { id: 'a', label: 'Привет, Макс', isCode: true },
            { id: 'b', label: 'Привет, {name}', isCode: true },
            { id: 'c', label: 'SyntaxError', isCode: false },
          ],
          correctOptionId: 'b',
          explanation: 'Без префикса f фигурные скобки считаются обычными символами текста.',
        },
        {
          id: 'py4_s3',
          type: 'tap_to_fill',
          prompt: 'Собери f-строку для вывода счёта.',
          template: 'score = 99\nprint({{slot_1}}"Счёт: {{slot_2}}score{{slot_3}}")',
          slots: [
            { id: 'slot_1', placeholder: 'префикс' },
            { id: 'slot_2', placeholder: 'скобка' },
            { id: 'slot_3', placeholder: 'скобка' },
          ],
          tokenBank: [
            { id: 't1', value: 'f', isTrap: false },
            { id: 't2', value: '{', isTrap: false },
            { id: 't3', value: '}', isTrap: false },
            { id: 't4', value: '$', isTrap: true },
            { id: 't5', value: '(', isTrap: true },
          ],
          solution: {
            slot_1: 'f',
            slot_2: '{',
            slot_3: '}',
          },
          explanation: 'В Python используется префикс f и фигурные скобки { }.',
        },
        {
          id: 'py4_s4',
          type: 'bug_fix',
          prompt: 'Исправь баг: строка не подставляет значение level, потому что забыт префикс f.',
          bugDescription: 'Отсутствует префикс f перед кавычкой строки.',
          hint: 'Добавь f прямо перед кавычкой: f"Уровень {level}"',
          template: 'level = 4\nprint({{slot_1}})',
          slots: [{ id: 'slot_1', placeholder: 'f"Уровень {level}"', initialValue: '"Уровень {level}"' }],
          constraints: {
            required_tokens: ['f', 'level'],
            message: 'Используй f-строку с переменной level.',
          },
          tests: [
            {
              id: 'py4_s4_t1',
              isHidden: false,
              inputDisplay: 'level = 4',
              expectedDisplay: 'Уровень 4',
              harnessCode: '__actual__ = __stdout__.strip()\n__expected__ = "Уровень 4"',
            },
          ],
        },
        {
          id: 'py4_s5',
          type: 'code_slot',
          prompt: 'Допиши format_badge(user, pts), чтобы она возвращала "<user> - <pts> XP".',
          hint: 'Используй f"{user} - {pts} XP".',
          template: 'def format_badge(user, pts):\n    return {{slot_1}}',
          slots: [{ id: 'slot_1', placeholder: 'f"{user} - {pts} XP"', initialValue: '' }],
          constraints: {
            required_tokens: ['user', 'pts'],
            required_ast: ['return_statement'],
            message: 'Сформируй строку динамически из параметров user и pts.',
          },
          tests: [
            {
              id: 'py4_s5_t1',
              isHidden: false,
              inputDisplay: 'format_badge("Кира", 25)',
              expectedDisplay: '"Кира - 25 XP"',
              harnessCode: '__actual__ = format_badge("Кира", 25)\n__expected__ = "Кира - 25 XP"',
            },
            {
              id: 'py4_s5_t2',
              isHidden: true,
              inputDisplay: 'format_badge("Leo", 0)',
              expectedDisplay: '"Leo - 0 XP"',
              harnessCode: '__actual__ = format_badge("Leo", 0)\n__expected__ = "Leo - 0 XP"',
            },
          ],
        },
      ],
    },
  },
  {
    id: '11111111-1111-4111-8111-111111111105',
    languageId: 'python',
    moduleIndex: 1,
    moduleTitle: 'Базовый синтаксис',
    lessonIndex: 5,
    title: 'Условные операторы if / else',
    xpReward: 25,
    gemsReward: 10,
    estimatedMinutes: 4,
    content: {
      version: 2,
      summary: 'Научись принимать решения в коде через if / else, сравнения и отступы в 4 пробела.',
      steps: [
        {
          id: 'py5_s1',
          type: 'theory',
          title: 'Развилка if / else и отступы Python',
          body: 'Оператор if проверяет условие (например, x >= 10). В отличие от JS, C++ и Rust, в Python нет фигурных скобок { } — границы блока задаются двоеточием : и отступом ровно в 4 пробела!',
          codeExample: 'if hearts > 0:\n    print("Играем")\nelse:\n    print("Нужны жизни")',
          codeBreakdown: [
            {
              token: 'if',
              role: 'Проверка условия',
              explanation: 'Выполняет вложенный блок, только если условие истинно.',
            },
            {
              token: ':',
              role: 'Двоеточие заголовка',
              explanation: 'Обязательный символ в конце строк if и else.',
            },
            {
              token: '    print("Играем")',
              role: 'Отступ (4 пробела)',
              explanation: 'Показывает Python, что строка относится к ветке if.',
            },
          ],
          tip: 'Для сравнения на равенство используй ==, а не =.',
        },
        {
          id: 'py5_s2',
          type: 'quiz',
          prompt: 'Почему этот код на Python вызовет ошибку SyntaxError?',
          codeSnippet: 'if score == 100\n    print("Победа!")',
          options: [
            { id: 'a', label: 'Пропущено двоеточие : после 100', isCode: false },
            { id: 'b', label: 'В Python нельзя сравнивать числа через ==', isCode: false },
            { id: 'c', label: 'Нужны фигурные скобки { } вокруг print', isCode: false },
          ],
          correctOptionId: 'a',
          explanation: 'В Python после условия if всегда ставится двоеточие :.',
        },
        {
          id: 'py5_s3',
          type: 'tap_to_fill',
          prompt: 'Собери условие проверки доступа по возрасту (>= 18).',
          template: 'if age {{slot_1}} 18{{slot_2}}\n    status = "OK"\n{{slot_3}}:\n    status = "NO"',
          slots: [
            { id: 'slot_1', placeholder: 'оператор' },
            { id: 'slot_2', placeholder: 'конец строки' },
            { id: 'slot_3', placeholder: 'иначе' },
          ],
          tokenBank: [
            { id: 't1', value: '>=', isTrap: false },
            { id: 't2', value: ':', isTrap: false },
            { id: 't3', value: 'else', isTrap: false },
            { id: 't4', value: '{', isTrap: true },
            { id: 't5', value: '=>', isTrap: true },
          ],
          solution: {
            slot_1: '>=',
            slot_2: ':',
            slot_3: 'else',
          },
          explanation: 'Оператор «больше или равно» пишется >=, заголовок завершается :, а ветка «иначе» — else:.',
        },
        {
          id: 'py5_s4',
          type: 'bug_fix',
          prompt: 'Исправь ошибку сравнения: новичок поставил = вместо == в условии if.',
          bugDescription: 'Внутри условия if нельзя использовать оператор присваивания =.',
          hint: 'Замени = на ==.',
          template: 'def check_pin(pin):\n    if {{slot_1}}:\n        return "OK"\n    return "FAIL"',
          slots: [{ id: 'slot_1', placeholder: 'pin == 1234', initialValue: 'pin = 1234' }],
          constraints: {
            required_tokens: ['==', 'pin'],
            required_ast: ['if_statement'],
            message: 'Используй оператор сравнения == в условии.',
          },
          tests: [
            {
              id: 'py5_s4_t1',
              isHidden: false,
              inputDisplay: 'check_pin(1234)',
              expectedDisplay: '"OK"',
              harnessCode: '__actual__ = check_pin(1234)\n__expected__ = "OK"',
            },
            {
              id: 'py5_s4_t2',
              isHidden: true,
              inputDisplay: 'check_pin(9999)',
              expectedDisplay: '"FAIL"',
              harnessCode: '__actual__ = check_pin(9999)\n__expected__ = "FAIL"',
            },
          ],
        },
        {
          id: 'py5_s5',
          type: 'code_slot',
          prompt: 'Напиши проверку в check_pass(score): если score >= 60, верни "Pass", иначе "Retry".',
          hint: 'В слот 1 впиши score >= 60, в слот 2 — "Retry".',
          template: 'def check_pass(score):\n    if {{slot_1}}:\n        return "Pass"\n    else:\n        return {{slot_2}}',
          slots: [
            { id: 'slot_1', placeholder: 'score >= 60', initialValue: '' },
            { id: 'slot_2', placeholder: '"Retry"', initialValue: '' },
          ],
          constraints: {
            required_tokens: ['score'],
            required_ast: ['if_statement', 'return_statement'],
            message: 'Используй оператор if и сравнение с параметром score.',
          },
          tests: [
            {
              id: 'py5_s5_t1',
              isHidden: false,
              inputDisplay: 'check_pass(75)',
              expectedDisplay: '"Pass"',
              harnessCode: '__actual__ = check_pass(75)\n__expected__ = "Pass"',
            },
            {
              id: 'py5_s5_t2',
              isHidden: true,
              inputDisplay: 'check_pass(60)',
              expectedDisplay: '"Pass"',
              harnessCode: '__actual__ = check_pass(60)\n__expected__ = "Pass"',
            },
            {
              id: 'py5_s5_t3',
              isHidden: true,
              inputDisplay: 'check_pass(40)',
              expectedDisplay: '"Retry"',
              harnessCode: '__actual__ = check_pass(40)\n__expected__ = "Retry"',
            },
          ],
        },
      ],
    },
  },
];
