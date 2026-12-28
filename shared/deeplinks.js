export const DEEPLINK_PACKS = {
  tones: {
    slug: 'tones',
    title: 'Тоны: 5 ловушек',
    subtitle: 'Один тон — и смысл совсем другой. Проверим на 5 парах.',
    deckTitle: 'Из ролика: Тоны',
    items: [
      {
        hanzi: '水饺',
        pinyin: 'shuǐjiǎo',
        translation: 'пельмени',
        prompt: 'Как сказать «пельмени», чтобы не предложить «поспать» (shuìjiào)?',
        options: ['shuǐjiǎo (3 + 3)', 'shuìjiào (4 + 4)', 'shuījiāo (1 + 1)', 'shuíjiáo (2 + 2)'],
        answerIndex: 0,
        note: '水饺 (shuǐjiǎo) — пельмени, а 睡觉 (shuìjiào) — спать.',
      },
      {
        hanzi: '问',
        pinyin: 'wèn',
        translation: 'спросить',
        prompt: 'Какой тон у слова «спросить» (чтобы случайно не сказать «поцеловать»)?',
        options: ['wěn (3-й тон)', 'wèn (4-й тон)', 'wēn (1-й тон)', 'wén (2-й тон)'],
        answerIndex: 1,
        note: '问 (wèn, 4-й тон) — спросить, 吻 (wěn, 3-й тон) — поцеловать.',
      },
      {
        hanzi: '妈',
        pinyin: 'mā',
        translation: 'мама',
        prompt: 'Где здесь «мама», а не «лошадь»?',
        options: ['mǎ (3-й тон)', 'mà (4-й тон)', 'mā (1-й тон)', 'má (2-й тон)'],
        answerIndex: 2,
        note: '妈 (mā, 1-й тон) — мама, 马 (mǎ, 3-й тон) — лошадь.',
      },
      {
        hanzi: '买',
        pinyin: 'mǎi',
        translation: 'купить',
        prompt: 'Ты в магазине и хочешь сказать «купить». Какой тон нужен?',
        options: ['mài (4-й тон)', 'mǎi (3-й тон)', 'māi (1-й тон)', 'mái (2-й тон)'],
        answerIndex: 1,
        note: '买 (mǎi, 3-й тон) — купить, 卖 (mài, 4-й тон) — продать.',
      },
      {
        hanzi: '汤',
        pinyin: 'tāng',
        translation: 'суп',
        prompt: 'Как попросить «суп», а не «сахар / конфету»?',
        options: ['táng (2-й тон)', 'tǎng (3-й тон)', 'tàng (4-й тон)', 'tāng (1-й тон)'],
        answerIndex: 3,
        note: '汤 (tāng, 1-й тон) — суп, 糖 (táng, 2-й тон) — сахар или конфета.',
      },
    ],
  },
  hanzi: {
    slug: 'hanzi',
    title: 'Иероглифы: 5 загадок',
    subtitle: 'Угадай значение по картинке-логике внутри иероглифа.',
    deckTitle: 'Из ролика: Иероглифы',
    items: [
      {
        hanzi: '尖',
        pinyin: 'jiān',
        translation: 'острый',
        prompt: 'Сверху 小 (маленький), снизу 大 (большой). Что значит 尖?',
        options: ['острый', 'высокий', 'лёгкий', 'старый'],
        answerIndex: 0,
        note: '尖 (jiān) — острый: к верхушке сужается, как кончик иглы.',
      },
      {
        hanzi: '休',
        pinyin: 'xiū',
        translation: 'отдыхать',
        prompt: 'Человек 亻 прислонился к дереву 木. Что значит 休?',
        options: ['работать', 'отдыхать', 'гулять', 'строить'],
        answerIndex: 1,
        note: '休 (xiū) — отдыхать, делать перерыв.',
      },
      {
        hanzi: '明',
        pinyin: 'míng',
        translation: 'светлый, ясный',
        prompt: 'Солнце 日 рядом с луной 月. Что значит 明?',
        options: ['ночь', 'светлый, ясный', 'погода', 'тепло'],
        answerIndex: 1,
        note: '明 (míng) — светлый, ясный; в слове 明天 значит «завтра».',
      },
      {
        hanzi: '林',
        pinyin: 'lín',
        translation: 'лес, роща',
        prompt: 'Два дерева 木 стоят рядом. Что значит 林?',
        options: ['сад', 'парк', 'лес, роща', 'лист'],
        answerIndex: 2,
        note: '林 (lín) — роща, лес (а три дерева 森 — дремучий лес).',
      },
      {
        hanzi: '众',
        pinyin: 'zhòng',
        translation: 'толпа, много людей',
        prompt: 'Три человека 人 вместе. Что значит 众?',
        options: ['семья', 'друзья', 'толпа, много людей', 'соседи'],
        answerIndex: 2,
        note: '众 (zhòng) — толпа, множество людей.',
      },
    ],
  },
  restaurant: {
    slug: 'restaurant',
    title: 'В кафе: 5 нужных фраз',
    subtitle: 'Чтобы заказать еду в Китае без лишней остроты и неловкости.',
    deckTitle: 'Из ролика: В кафе',
    items: [
      {
        hanzi: '微辣',
        pinyin: 'wēilà',
        translation: 'чуть-чуть остро',
        prompt: 'Что значит 微辣, когда тебя спрашивают про остроту блюда?',
        options: ['без острого', 'чуть-чуть остро', 'очень остро', 'кисло-сладкое'],
        answerIndex: 1,
        note: '微辣 (wēilà) — слабоострое, «чуть-чуть остро».',
      },
      {
        hanzi: '不要辣',
        pinyin: 'búyào là',
        translation: 'без острого',
        prompt: 'Как попросить приготовить блюдо совсем без перца?',
        options: ['不要辣 (búyào là)', '微辣 (wēilà)', '买单 (mǎidān)', '菜单 (càidān)'],
        answerIndex: 0,
        note: '不要辣 (búyào là) — не надо острого.',
      },
      {
        hanzi: '水饺',
        pinyin: 'shuǐjiǎo',
        translation: 'пельмени',
        prompt: 'Какое блюдо скрывается за иероглифами 水饺?',
        options: ['лапша', 'варёные пельмени', 'жареный рис', 'зелёный чай'],
        answerIndex: 1,
        note: '水饺 (shuǐjiǎo) — варёные пельмени (буквально «водные пельмени»).',
      },
      {
        hanzi: '菜单',
        pinyin: 'càidān',
        translation: 'меню',
        prompt: 'Что ты просишь, когда говоришь официанту 菜单?',
        options: ['палочки', 'воду', 'меню', 'счёт'],
        answerIndex: 2,
        note: '菜单 (càidān) — меню (菜 блюдо + 单 список).',
      },
      {
        hanzi: '买单',
        pinyin: 'mǎidān',
        translation: 'счёт, пожалуйста',
        prompt: 'Поели вкусно — пора платить. Что сказать?',
        options: ['菜单 (càidān)', '买单 (mǎidān)', '水饺 (shuǐjiǎo)', '微辣 (wēilà)'],
        answerIndex: 1,
        note: '买单 (mǎidān) — «счёт, пожалуйста» / оплатить заказ.',
      },
    ],
  },
  drama: {
    slug: 'drama',
    title: 'Из дорам: 5 живых фраз',
    subtitle: 'То, что герои говорят в каждой серии, но редко дают в учебниках.',
    deckTitle: 'Из ролика: Дорамы',
    items: [
      {
        hanzi: '不会吧',
        pinyin: 'búhuì ba',
        translation: 'да ладно! / не может быть!',
        prompt: 'Герой в шоке восклицает 不会吧! Что это значит?',
        options: ['я не умею', 'да ладно! / не может быть!', 'не уходи', 'подожди меня'],
        answerIndex: 1,
        note: '不会吧 (búhuì ba) — разговорное «да ладно!», «серьёзно?!».',
      },
      {
        hanzi: '吃醋',
        pinyin: 'chīcù',
        translation: 'ревновать',
        prompt: 'Буквально 吃醋 — «есть уксус». А в отношениях это значит…',
        options: ['обижаться', 'ревновать', 'злиться', 'скучать'],
        answerIndex: 1,
        note: '吃醋 (chīcù) — ревновать.',
      },
      {
        hanzi: '毁了',
        pinyin: 'huǐle',
        translation: 'всё пропало',
        prompt: 'Когда план рухнул и герой шепчет 毁了, что он имеет в виду?',
        options: ['получилось!', 'всё пропало', 'забудь', 'я устал'],
        answerIndex: 1,
        note: '毁了 (huǐle) — всё испорчено, всё пропало.',
      },
      {
        hanzi: '你好坏',
        pinyin: 'nǐ hǎo huài',
        translation: 'ну ты и хулиган',
        prompt: 'Фраза 你好坏 часто звучит в романтических сценах. Какой у неё оттенок?',
        options: ['серьёзное оскорбление', 'игривое «ну ты и хулиган»', 'ты заболел?', 'ты опоздал'],
        answerIndex: 1,
        note: '你好坏 (nǐ hǎo huài) в дорамах обычно звучит кокетливо, с улыбкой.',
      },
      {
        hanzi: '想你',
        pinyin: 'xiǎng nǐ',
        translation: 'скучаю по тебе',
        prompt: 'Короткое сообщение 想你 в финале серии — это…',
        options: ['думаю о работе', 'скучаю по тебе', 'жду звонка', 'прости меня'],
        answerIndex: 1,
        note: '想你 (xiǎng nǐ) — скучаю по тебе.',
      },
    ],
  },
  quiz: {
    slug: 'quiz',
    title: 'Быстрый тест: 5 слов',
    subtitle: 'Проверь китайскую логику — пять слов, которые легко запомнить с первого раза.',
    deckTitle: 'Из ролика: Быстрый тест',
    items: [
      {
        hanzi: '电脑',
        pinyin: 'diànnǎo',
        translation: 'компьютер',
        prompt: 'Буквально «электрический мозг» (电 + 脑). Что это?',
        options: ['телефон', 'компьютер', 'телевизор', 'интернет'],
        answerIndex: 1,
        note: '电脑 (diànnǎo) — компьютер.',
      },
      {
        hanzi: '冰箱',
        pinyin: 'bīngxiāng',
        translation: 'холодильник',
        prompt: 'Буквально «ледяной ящик» (冰 + 箱). Что это?',
        options: ['мороженое', 'кондиционер', 'холодильник', 'термос'],
        answerIndex: 2,
        note: '冰箱 (bīngxiāng) — холодильник.',
      },
      {
        hanzi: '熊猫',
        pinyin: 'xióngmāo',
        translation: 'панда',
        prompt: 'Буквально «медведь-кот» (熊 + 猫). Кто это?',
        options: ['енот', 'панда', 'тигр', 'рысь'],
        answerIndex: 1,
        note: '熊猫 (xióngmāo) — панда.',
      },
      {
        hanzi: '企鹅',
        pinyin: 'qǐ\'é',
        translation: 'пингвин',
        prompt: 'Буквально «стоящий на цыпочках гусь» (企 + 鹅). Кто это?',
        options: ['фламинго', 'журавль', 'пингвин', 'страус'],
        answerIndex: 2,
        note: '企鹅 (qǐ\'é) — пингвин.',
      },
      {
        hanzi: '电影',
        pinyin: 'diànyǐng',
        translation: 'кино, фильм',
        prompt: 'Буквально «электрическая тень» (电 + 影). Что это?',
        options: ['фотография', 'кино, фильм', 'фонарик', 'театр'],
        answerIndex: 1,
        note: '电影 (diànyǐng) — кино, фильм.',
      },
    ],
  },
};


export const SITE_DECKS = {
  "first-trip-china": {
    "slug": "first-trip-china",
    "title": "Первая поездка в Китай",
    "badge": "Путешествие",
    "description": "Слова, которые реально выручают на кассе, в метро, отеле и когда нужно спросить дорогу.",
    "words": [
      {
        "slug": "nihao",
        "hanzi": "你好",
        "pinyin": "nǐ hǎo",
        "translation": "привет; здравствуйте",
        "example_zh": "你好！",
        "example_ru": "Привет!"
      },
      {
        "slug": "xiexie",
        "hanzi": "谢谢",
        "pinyin": "xièxie",
        "translation": "спасибо",
        "example_zh": "谢谢你。",
        "example_ru": "Спасибо тебе."
      },
      {
        "slug": "duibuqi",
        "hanzi": "对不起",
        "pinyin": "duìbuqǐ",
        "translation": "простите; извините",
        "example_zh": "对不起，我来晚了。",
        "example_ru": "Простите, я опоздал."
      },
      {
        "slug": "qing",
        "hanzi": "请",
        "pinyin": "qǐng",
        "translation": "пожалуйста; просить",
        "example_zh": "请坐。",
        "example_ru": "Садитесь, пожалуйста."
      },
      {
        "slug": "duoshao",
        "hanzi": "多少",
        "pinyin": "duōshao",
        "translation": "сколько",
        "example_zh": "这个多少钱？",
        "example_ru": "Сколько это стоит?"
      },
      {
        "slug": "qian",
        "hanzi": "钱",
        "pinyin": "qián",
        "translation": "деньги",
        "example_zh": "我没有钱。",
        "example_ru": "У меня нет денег."
      },
      {
        "slug": "zher",
        "hanzi": "这儿",
        "pinyin": "zhèr",
        "translation": "здесь; сюда",
        "example_zh": "请坐这儿。",
        "example_ru": "Садитесь, пожалуйста, сюда."
      },
      {
        "slug": "nar",
        "hanzi": "哪儿",
        "pinyin": "nǎr",
        "translation": "где; куда",
        "example_zh": "你去哪儿？",
        "example_ru": "Куда ты идёшь?"
      },
      {
        "slug": "qu",
        "hanzi": "去",
        "pinyin": "qù",
        "translation": "идти; ехать; уходить",
        "example_zh": "你去哪儿？",
        "example_ru": "Куда ты идёшь?"
      },
      {
        "slug": "huochezhan",
        "hanzi": "火车站",
        "pinyin": "huǒchēzhàn",
        "translation": "вокзал",
        "example_zh": "火车站在哪儿？",
        "example_ru": "Где вокзал?"
      },
      {
        "slug": "fandian",
        "hanzi": "饭店",
        "pinyin": "fàndiàn",
        "translation": "ресторан; гостиница",
        "example_zh": "我们去饭店。",
        "example_ru": "Мы идём в ресторан."
      },
      {
        "slug": "jichang",
        "hanzi": "机场",
        "pinyin": "jīchǎng",
        "translation": "аэропорт",
        "example_zh": "我去机场。",
        "example_ru": "Я еду в аэропорт."
      }
    ]
  },
  "cdrama-phrases": {
    "slug": "cdrama-phrases",
    "title": "Живые фразы из дорам",
    "badge": "Дорамы",
    "description": "Эмоции, обращения и разговорные связки, которые звучат в каждой второй серии китайских сериалов.",
    "words": [
      {
        "slug": "xihuan",
        "hanzi": "喜欢",
        "pinyin": "xǐhuan",
        "translation": "нравиться; любить",
        "example_zh": "我喜欢茶。",
        "example_ru": "Мне нравится чай."
      },
      {
        "slug": "ai",
        "hanzi": "爱",
        "pinyin": "ài",
        "translation": "любить",
        "example_zh": "我爱妈妈。",
        "example_ru": "Я люблю маму."
      },
      {
        "slug": "pengyou",
        "hanzi": "朋友",
        "pinyin": "péngyou",
        "translation": "друг",
        "example_zh": "他是我的朋友。",
        "example_ru": "Он мой друг."
      },
      {
        "slug": "duibuqi",
        "hanzi": "对不起",
        "pinyin": "duìbuqǐ",
        "translation": "простите; извините",
        "example_zh": "对不起，我来晚了。",
        "example_ru": "Простите, я опоздал."
      },
      {
        "slug": "meiguanxi",
        "hanzi": "没关系",
        "pinyin": "méi guānxi",
        "translation": "ничего страшного",
        "example_zh": "没关系。",
        "example_ru": "Ничего страшного."
      },
      {
        "slug": "zhidao",
        "hanzi": "知道",
        "pinyin": "zhīdào",
        "translation": "знать (факт)",
        "example_zh": "我知道。",
        "example_ru": "Я знаю."
      },
      {
        "slug": "juede",
        "hanzi": "觉得",
        "pinyin": "juéde",
        "translation": "считать; казаться",
        "example_zh": "我觉得很好。",
        "example_ru": "Мне кажется, это хорошо."
      },
      {
        "slug": "weishenme",
        "hanzi": "为什么",
        "pinyin": "wèishénme",
        "translation": "почему",
        "example_zh": "你为什么学习汉语？",
        "example_ru": "Почему ты учишь китайский?"
      },
      {
        "slug": "yinwei",
        "hanzi": "因为",
        "pinyin": "yīnwèi",
        "translation": "потому что",
        "example_zh": "因为下雨，我不去。",
        "example_ru": "Я не пойду, потому что идёт дождь."
      },
      {
        "slug": "suoyi",
        "hanzi": "所以",
        "pinyin": "suǒyǐ",
        "translation": "поэтому",
        "example_zh": "下雨了，所以我不去。",
        "example_ru": "Пошёл дождь, поэтому я не пойду."
      },
      {
        "slug": "zhen",
        "hanzi": "真",
        "pinyin": "zhēn",
        "translation": "действительно; правда",
        "example_zh": "真好！",
        "example_ru": "Как хорошо!"
      },
      {
        "slug": "xingfu",
        "hanzi": "幸福",
        "pinyin": "xìngfú",
        "translation": "счастье; счастливый",
        "example_zh": "祝你幸福！",
        "example_ru": "Желаю тебе счастья!"
      }
    ]
  },
  "chinese-cafe": {
    "slug": "chinese-cafe",
    "title": "В китайском кафе и ресторане",
    "badge": "Еда и напитки",
    "description": "Как заказать чай, лапшу или рис, попросить счёт и не запутаться в базовом меню.",
    "words": [
      {
        "slug": "chi",
        "hanzi": "吃",
        "pinyin": "chī",
        "translation": "есть; кушать",
        "example_zh": "我吃米饭。",
        "example_ru": "Я ем рис."
      },
      {
        "slug": "he",
        "hanzi": "喝",
        "pinyin": "hē",
        "translation": "пить",
        "example_zh": "我喝茶。",
        "example_ru": "Я пью чай."
      },
      {
        "slug": "cha",
        "hanzi": "茶",
        "pinyin": "chá",
        "translation": "чай",
        "example_zh": "我喜欢茶。",
        "example_ru": "Мне нравится чай."
      },
      {
        "slug": "shui",
        "hanzi": "水",
        "pinyin": "shuǐ",
        "translation": "вода",
        "example_zh": "我想喝水。",
        "example_ru": "Я хочу пить воду."
      },
      {
        "slug": "mifan",
        "hanzi": "米饭",
        "pinyin": "mǐfàn",
        "translation": "варёный рис",
        "example_zh": "我吃米饭。",
        "example_ru": "Я ем рис."
      },
      {
        "slug": "mian",
        "hanzi": "面条",
        "pinyin": "miàntiáo",
        "translation": "лапша",
        "example_zh": "我吃面条。",
        "example_ru": "Я ем лапшу."
      },
      {
        "slug": "cai",
        "hanzi": "菜",
        "pinyin": "cài",
        "translation": "блюдо; овощи",
        "example_zh": "这个菜很好吃。",
        "example_ru": "Это блюдо очень вкусное."
      },
      {
        "slug": "shuiguo",
        "hanzi": "水果",
        "pinyin": "shuǐguǒ",
        "translation": "фрукты",
        "example_zh": "我喜欢水果。",
        "example_ru": "Я люблю фрукты."
      },
      {
        "slug": "kafei",
        "hanzi": "咖啡",
        "pinyin": "kāfēi",
        "translation": "кофе",
        "example_zh": "我喝咖啡。",
        "example_ru": "Я пью кофе."
      },
      {
        "slug": "niunai",
        "hanzi": "牛奶",
        "pinyin": "niúnǎi",
        "translation": "молоко",
        "example_zh": "我想喝牛奶。",
        "example_ru": "Я хочу молока."
      },
      {
        "slug": "haochi",
        "hanzi": "好吃",
        "pinyin": "hǎochī",
        "translation": "вкусный (о еде)",
        "example_zh": "米饭很好吃。",
        "example_ru": "Рис очень вкусный."
      },
      {
        "slug": "fuwuyuan",
        "hanzi": "服务员",
        "pinyin": "fúwùyuán",
        "translation": "официант; сотрудник сервиса",
        "example_zh": "服务员，请给我茶。",
        "example_ru": "Официант, дайте мне чай, пожалуйста."
      },
      {
        "slug": "maidan",
        "hanzi": "买单",
        "pinyin": "mǎidān",
        "translation": "оплатить счёт; попросить счёт",
        "example_zh": "服务员，买单！",
        "example_ru": "Официант, счёт, пожалуйста!"
      }
    ]
  },
  "hsk1-starter": {
    "slug": "hsk1-starter",
    "title": "База HSK 1 для старта с нуля",
    "badge": "HSK 1",
    "description": "Первые 12 опорных слов, из которых уже можно собирать простые фразы о себе и задавать вопросы.",
    "words": [
      {
        "slug": "wo",
        "hanzi": "我",
        "pinyin": "wǒ",
        "translation": "я",
        "example_zh": "我是学生。",
        "example_ru": "Я студент."
      },
      {
        "slug": "ni",
        "hanzi": "你",
        "pinyin": "nǐ",
        "translation": "ты",
        "example_zh": "你好！",
        "example_ru": "Привет!"
      },
      {
        "slug": "shi",
        "hanzi": "是",
        "pinyin": "shì",
        "translation": "быть; являться",
        "example_zh": "我是学生。",
        "example_ru": "Я студент."
      },
      {
        "slug": "bu",
        "hanzi": "不",
        "pinyin": "bù",
        "translation": "не",
        "example_zh": "我不是老师。",
        "example_ru": "Я не учитель."
      },
      {
        "slug": "ma-q",
        "hanzi": "吗",
        "pinyin": "ma",
        "translation": "вопросительная частица",
        "example_zh": "你好吗？",
        "example_ru": "Как дела?"
      },
      {
        "slug": "hao",
        "hanzi": "好",
        "pinyin": "hǎo",
        "translation": "хороший; хорошо",
        "example_zh": "很好。",
        "example_ru": "Очень хорошо."
      },
      {
        "slug": "hen",
        "hanzi": "很",
        "pinyin": "hěn",
        "translation": "очень",
        "example_zh": "我很好。",
        "example_ru": "У меня всё хорошо."
      },
      {
        "slug": "laoshi",
        "hanzi": "老师",
        "pinyin": "lǎoshī",
        "translation": "учитель",
        "example_zh": "他是老师。",
        "example_ru": "Он учитель."
      },
      {
        "slug": "xuesheng",
        "hanzi": "学生",
        "pinyin": "xuéshēng",
        "translation": "студент; ученик",
        "example_zh": "我是学生。",
        "example_ru": "Я студент."
      },
      {
        "slug": "xuexi",
        "hanzi": "学习",
        "pinyin": "xuéxí",
        "translation": "учиться; изучать",
        "example_zh": "我学习汉语。",
        "example_ru": "Я изучаю китайский."
      },
      {
        "slug": "hanyu",
        "hanzi": "汉语",
        "pinyin": "Hànyǔ",
        "translation": "китайский язык",
        "example_zh": "我学习汉语。",
        "example_ru": "Я изучаю китайский."
      },
      {
        "slug": "zaijian",
        "hanzi": "再见",
        "pinyin": "zàijiàn",
        "translation": "до свидания",
        "example_zh": "老师，再见！",
        "example_ru": "До свидания, учитель!"
      }
    ]
  }
};

const SAFE_PARAM_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export function sanitizeStartParam(raw) {
  const clean = String(raw || '').trim();
  if (!clean || !SAFE_PARAM_RE.test(clean)) return null;
  return clean;
}

export function parseStartParam({ tg = null, maxApp = null, launch = null, location = null } = {}) {
  const fromTg = sanitizeStartParam(tg?.initDataUnsafe?.start_param);
  if (fromTg) return fromTg;

  const fromMax = sanitizeStartParam(maxApp?.start_param || maxApp?.initDataUnsafe?.start_param);
  if (fromMax) return fromMax;

  const search = String(launch?.search || location?.search || '');
  if (search) {
    try {
      const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
      const deckParam = sanitizeStartParam(params.get('deck'));
      if (deckParam && SITE_DECKS[deckParam.toLowerCase()]) {
        return `deck_${deckParam.toLowerCase()}`;
      }
      for (const key of ['startapp', 'start_param', 'deeplink']) {
        const hit = sanitizeStartParam(params.get(key));
        if (hit) return hit;
      }
    } catch { /* ignore malformed search */ }
  }

  const hash = String(launch?.hash || location?.hash || '');
  if (hash) {
    const shareMatch = hash.match(/^#\/?share\/([a-zA-Z0-9_-]{6,32})$/);
    if (shareMatch) return `share_${shareMatch[1]}`;
    const startMatch = hash.match(/^#\/?start\/([a-zA-Z0-9_-]{1,64})$/);
    if (startMatch) return sanitizeStartParam(startMatch[1]);
    const paramMatch = hash.match(/(?:^#|&)(?:startapp|start_param)=([a-zA-Z0-9_-]{1,64})(?:&|$)/);
    if (paramMatch) return sanitizeStartParam(paramMatch[1]);
  }

  return null;
}

export function resolveDeepLink(rawParam) {
  const clean = sanitizeStartParam(rawParam);
  if (!clean) return null;
  const lower = clean.toLowerCase();
  if (lower.startsWith('share_')) {
    const code = clean.slice(6);
    if (/^[a-zA-Z0-9_-]{6,32}$/.test(code)) {
      return { kind: 'share', code, slug: 'share' };
    }
    return null;
  }
  if (lower.startsWith('deck_')) {
    const deckSlug = lower.slice(5);
    if (SITE_DECKS[deckSlug]) {
      return { kind: 'deck', slug: deckSlug, deck: SITE_DECKS[deckSlug] };
    }
    return null;
  }
  if (lower.startsWith('word_')) {
    const wordSlug = lower.slice(5);
    if (wordSlug) {
      return { kind: 'word', slug: wordSlug };
    }
    return null;
  }
  if (lower === 'custom') return { kind: 'custom', slug: 'custom' };
  if (lower === 'import') return { kind: 'import', slug: 'import' };
  if (DEEPLINK_PACKS[lower]) {
    return { kind: 'pack', slug: lower, pack: DEEPLINK_PACKS[lower] };
  }
  return null;
}

export function parseWordPrefill({ launch = null, location = null } = {}) {
  const search = String(launch?.search || location?.search || '');
  if (!search) return { hanzi: '', pinyin: '', translation: '', slug: '' };
  try {
    const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
    const hanzi = String(params.get('word') || params.get('hanzi') || '').trim().slice(0, 60);
    const pinyin = String(params.get('pinyin') || '').trim().slice(0, 120);
    const translation = String(params.get('ru') || params.get('translation') || '').trim().slice(0, 160);
    const slug = String(params.get('slug') || '').trim().slice(0, 64);
    return { hanzi, pinyin, translation, slug };
  } catch {
    return { hanzi: '', pinyin: '', translation: '', slug: '' };
  }
}
