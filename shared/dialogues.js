export const DIALOGUES = {
  greetings: {
    id: 'dlg-greetings',
    title: 'Живая ситуация: первая встреча',
    scene: 'Ты встречаешь учителя у входа.',
    steps: [
      {
        speaker: 'Лаоша',
        zh: '你好！',
        py: 'Nǐ hǎo!',
        ru: 'Привет!',
        prompt: 'Как ответить на приветствие?',
        options: [
          { zh: '你好！', py: 'Nǐ hǎo!', ru: 'Привет!' },
          { zh: '再见！', py: 'Zàijiàn!', ru: 'До свидания!' },
          { zh: '谢谢！', py: 'Xièxie!', ru: 'Спасибо!' },
        ],
        correct: '你好！',
      },
      {
        speaker: 'Учитель',
        zh: '你怎么样？',
        py: 'Nǐ zěnmeyàng?',
        ru: 'Как ты?',
        prompt: 'Как сказать, что всё хорошо?',
        options: [
          { zh: '我很好。', py: 'Wǒ hěn hǎo.', ru: 'У меня всё хорошо.' },
          { zh: '我是学生。', py: 'Wǒ shì xuéshēng.', ru: 'Я студент.' },
          { zh: '再见。', py: 'Zàijiàn.', ru: 'До свидания.' },
        ],
        correct: '我很好。',
      },
      {
        speaker: 'Учитель',
        zh: '谢谢你。',
        py: 'Xièxie nǐ.',
        ru: 'Спасибо тебе.',
        prompt: 'Как ответить на спасибо?',
        options: [
          { zh: '不客气。', py: 'Bú kèqi.', ru: 'Не за что.' },
          { zh: '对不起。', py: 'Duìbuqǐ.', ru: 'Простите.' },
          { zh: '早上好。', py: 'Zǎoshang hǎo.', ru: 'Доброе утро.' },
        ],
        correct: '不客气。',
      },
    ],
  },
  food: {
    id: 'dlg-food',
    title: 'Живая ситуация: чайный стол',
    scene: 'Тебе предлагают чай и рис.',
    steps: [
      {
        speaker: 'Хозяин',
        zh: '你喝茶吗？',
        py: 'Nǐ hē chá ma?',
        ru: 'Будешь чай?',
        prompt: 'Как вежливо попросить чай?',
        options: [
          { zh: '我想喝茶。', py: 'Wǒ xiǎng hē chá.', ru: 'Я хочу чай.' },
          { zh: '我去学校。', py: 'Wǒ qù xuéxiào.', ru: 'Я иду в школу.' },
          { zh: '现在几点？', py: 'Xiànzài jǐ diǎn?', ru: 'Который час?' },
        ],
        correct: '我想喝茶。',
      },
      {
        speaker: 'Хозяин',
        zh: '米饭好吃吗？',
        py: 'Mǐfàn hǎochī ma?',
        ru: 'Рис вкусный?',
        prompt: 'Как сказать, что рис вкусный?',
        options: [
          { zh: '米饭很好吃。', py: 'Mǐfàn hěn hǎochī.', ru: 'Рис очень вкусный.' },
          { zh: '我没有猫。', py: 'Wǒ méiyǒu māo.', ru: 'У меня нет кошки.' },
          { zh: '今天星期一。', py: 'Jīntiān xīngqīyī.', ru: 'Сегодня понедельник.' },
        ],
        correct: '米饭很好吃。',
      },
      {
        speaker: 'Хозяин',
        zh: '还要茶吗？',
        py: 'Hái yào chá ma?',
        ru: 'Ещё чаю?',
        prompt: 'Как отказаться мягко и поблагодарить?',
        options: [
          { zh: '不要了，谢谢。', py: 'Bú yào le, xièxie.', ru: 'Больше не нужно, спасибо.' },
          { zh: '我是老师。', py: 'Wǒ shì lǎoshī.', ru: 'Я учитель.' },
          { zh: '你去哪儿？', py: 'Nǐ qù nǎr?', ru: 'Куда ты идёшь?' },
        ],
        correct: '不要了，谢谢。',
      },
    ],
  },
  shopping: {
    id: 'dlg-shopping',
    title: 'Живая ситуация: на рынке',
    scene: 'Ты выбираешь вещь и спрашиваешь цену.',
    steps: [
      {
        speaker: 'Продавец',
        zh: '你要什么？',
        py: 'Nǐ yào shénme?',
        ru: 'Что вам нужно?',
        prompt: 'Как спросить цену?',
        options: [
          { zh: '这个多少钱？', py: 'Zhège duōshao qián?', ru: 'Сколько это стоит?' },
          { zh: '你叫什么？', py: 'Nǐ jiào shénme?', ru: 'Как тебя зовут?' },
          { zh: '现在几点？', py: 'Xiànzài jǐ diǎn?', ru: 'Который час?' },
        ],
        correct: '这个多少钱？',
      },
      {
        speaker: 'Продавец',
        zh: '二十块。',
        py: 'Èrshí kuài.',
        ru: 'Двадцать юаней.',
        prompt: 'Как сказать, что дорого?',
        options: [
          { zh: '太贵了。', py: 'Tài guì le.', ru: 'Слишком дорого.' },
          { zh: '我很好。', py: 'Wǒ hěn hǎo.', ru: 'У меня всё хорошо.' },
          { zh: '请进。', py: 'Qǐng jìn.', ru: 'Входите.' },
        ],
        correct: '太贵了。',
      },
      {
        speaker: 'Продавец',
        zh: '可以便宜一点儿。',
        py: 'Kěyǐ piányi yìdiǎnr.',
        ru: 'Можно немного дешевле.',
        prompt: 'Как согласиться и взять вещь?',
        options: [
          { zh: '好，我要这个。', py: 'Hǎo, wǒ yào zhège.', ru: 'Хорошо, мне это.' },
          { zh: '我去机场。', py: 'Wǒ qù jīchǎng.', ru: 'Я еду в аэропорт.' },
          { zh: '他生病了。', py: 'Tā shēngbìng le.', ru: 'Он заболел.' },
        ],
        correct: '好，我要这个。',
      },
    ],
  },
  travel: {
    id: 'dlg-travel',
    title: 'Живая ситуация: до гостиницы',
    scene: 'Ты приехал в Китай. Водитель спрашивает, куда ехать.',
    steps: [
      {
        speaker: 'Водитель',
        zh: '你去哪儿？',
        py: 'Nǐ qù nǎr?',
        ru: 'Куда вы едете?',
        prompt: 'Как сказать, что тебе нужна гостиница?',
        options: [
          { zh: '我去宾馆。', py: 'Wǒ qù bīnguǎn.', ru: 'Я еду в гостиницу.' },
          { zh: '我吃米饭。', py: 'Wǒ chī mǐfàn.', ru: 'Я ем рис.' },
          { zh: '今天很冷。', py: 'Jīntiān hěn lěng.', ru: 'Сегодня холодно.' },
        ],
        correct: '我去宾馆。',
      },
      {
        speaker: 'Водитель',
        zh: '宾馆在火车站旁边。远吗？',
        py: 'Bīnguǎn zài huǒchēzhàn pángbiān. Yuǎn ma?',
        ru: 'Гостиница рядом с вокзалом. Далеко?',
        prompt: 'Как сказать, что недалеко?',
        options: [
          { zh: '不远，很近。', py: 'Bù yuǎn, hěn jìn.', ru: 'Недалеко, близко.' },
          { zh: '我是学生。', py: 'Wǒ shì xuéshēng.', ru: 'Я студент.' },
          { zh: '太贵了。', py: 'Tài guì le.', ru: 'Слишком дорого.' },
        ],
        correct: '不远，很近。',
      },
      {
        speaker: 'Водитель',
        zh: '到了。请进。',
        py: 'Dào le. Qǐng jìn.',
        ru: 'Приехали. Проходите.',
        prompt: 'Как поблагодарить водителя?',
        options: [
          { zh: '谢谢，再见！', py: 'Xièxie, zàijiàn!', ru: 'Спасибо, до свидания!' },
          { zh: '你几岁？', py: 'Nǐ jǐ suì?', ru: 'Сколько тебе лет?' },
          { zh: '我没有时间。', py: 'Wǒ méiyǒu shíjiān.', ru: 'У меня нет времени.' },
        ],
        correct: '谢谢，再见！',
      },
    ],
  },
};

export function dialogueForLesson(lessonId) {
  return DIALOGUES[lessonId] || null;
}

export function dialogueStepCorrect(step, picked) {
  return String(picked || '') === String(step?.correct || '');
}

export function dialogueComplete(dialogue, answers = []) {
  const steps = dialogue?.steps || [];
  return steps.length > 0 && steps.every((step, index) => dialogueStepCorrect(step, answers[index]));
}
