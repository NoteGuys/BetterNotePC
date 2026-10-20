// Release 1.3.2.0: four improvements followed by six fixes in Updates & Version.
const notes = {
  en: [
    'Smoother vertical scrolling through long notebooks with touch and the pen Hand tool.',
    'Pen Hand gestures glide after release, slow down naturally, and stop on a new contact.',
    'Added transparent taskbar icon resources for the Microsoft Store edition in light and dark themes.',
    'The active page follows the viewport with fewer page measurements while scrolling.',
    'Fixed rapid page flickering and unexpected jumps during fast vertical scrolling.',
    'Fixed remembered tab positions being treated as new page-jump commands.',
    'Pen Hand dragging stays attached to the workspace when offscreen pages unload.',
    'A rejected palm contact no longer prevents the pen Hand tool from gliding.',
    'Holding the pen still before release or canceling a gesture does not start a glide; new navigation stops it.',
    'Improved reopening at the remembered page and selecting pages at different zoom levels.'
  ],
  th: [
    'เลื่อนสมุดหลายหน้าในแนวตั้งได้ลื่นขึ้น ทั้งการใช้นิ้วและปากกาโหมดมือ',
    'ปากกาโหมดมือไหลต่อหลังยก ค่อย ๆ ช้าลง และหยุดเมื่อแตะลากใหม่',
    'เพิ่มไอคอน Taskbar แบบโปร่งใสสำหรับรุ่น Microsoft Store รองรับธีมสว่างและมืด',
    'เลขหน้าติดตามพื้นที่ที่กำลังดู โดยลดจำนวนการวัดตำแหน่งหน้าระหว่างเลื่อน',
    'แก้หน้ากระพริบสลับไปมาและกระโดดผิดตำแหน่งเมื่อเลื่อนแนวตั้งเร็ว ๆ',
    'แก้ตำแหน่งหน้าที่แท็บจำไว้ถูกตีความเป็นคำสั่งกระโดดหน้าใหม่',
    'ลากด้วยปากกาโหมดมือต่อเนื่องได้ แม้หน้าที่พ้นจอถูกพักการแสดงผล',
    'แก้ฝ่ามือที่ระบบบล็อกไว้ไปตัดการไหลของปากกาโหมดมือ',
    'หยุดปากกาค้างก่อนยกหรือยกเลิกท่าทางแล้วจะไม่ไหลต่อ และหยุดไหลเมื่อเริ่มนำทางใหม่',
    'ปรับการเปิดกลับหน้าที่จำไว้และการเลือกหน้าเมื่อใช้ระดับซูมต่างกัน'
  ],
  zh: [
    '改善长笔记本的纵向滚动，支持手指和笔的手形工具。',
    '笔的手形工具在抬笔后继续滑动、逐渐减速，再次接触即可停止。',
    '为 Microsoft Store 版添加透明任务栏图标资源，支持浅色和深色主题。',
    '当前页跟随可视区域，滚动时减少页面位置测量。',
    '修复快速纵向滚动时页面反复闪烁和意外跳转的问题。',
    '修复将标签页记住的位置误当成新跳页指令的问题。',
    '屏幕外页面暂停显示时，笔的手形拖动仍保持连续。',
    '被屏蔽的手掌接触不再阻止手形工具的惯性滑动。',
    '抬笔前停住或取消手势不会触发滑动；开始新的导航会停止滑动。',
    '改善返回记住的页面以及在不同缩放比例下选择页面的行为。'
  ],
  ru: [
    'Более плавная вертикальная прокрутка длинных блокнотов пальцем и пером в режиме «Рука».',
    'После отрыва пера прокрутка продолжается с замедлением; новое касание останавливает её.',
    'Добавлены прозрачные значки панели задач для версии Microsoft Store в светлой и тёмной темах.',
    'Текущая страница следует за областью просмотра с меньшим числом измерений при прокрутке.',
    'Исправлены мерцание страниц и неожиданные скачки при быстрой вертикальной прокрутке.',
    'Сохранённая позиция вкладки больше не воспринимается как новая команда перехода.',
    'Перетаскивание пером в режиме «Рука» не прерывается при выгрузке невидимых страниц.',
    'Заблокированное касание ладони больше не мешает инерционной прокрутке пером.',
    'Пауза перед отрывом пера или отмена жеста не запускает инерцию; новая навигация останавливает её.',
    'Улучшены возврат к сохранённой странице и выбор страниц при разном масштабе.'
  ],
  ar: [
    'تمرير عمودي أكثر سلاسة في الدفاتر الطويلة بالإصبع وبالقلم في وضع اليد.',
    'يستمر التمرير بعد رفع القلم ويتباطأ تدريجيًا، ويتوقف عند بدء لمسة جديدة.',
    'أضفنا أيقونات شفافة لشريط المهام لإصدار Microsoft Store في المظهرين الفاتح والداكن.',
    'تتبع الصفحة الحالية المنطقة المعروضة مع تقليل قياس مواضع الصفحات أثناء التمرير.',
    'أصلحنا وميض الصفحات والقفزات غير المتوقعة أثناء التمرير العمودي السريع.',
    'لم يعد موضع الصفحة المحفوظ في علامة التبويب يُفسَّر كأمر انتقال جديد.',
    'يستمر السحب بالقلم في وضع اليد عند إيقاف عرض الصفحات الخارجة عن الشاشة.',
    'لم تعد لمسة راحة اليد المحظورة تمنع استمرار التمرير بالقلم.',
    'لا يبدأ التمرير التلقائي عند تثبيت القلم قبل رفعه أو إلغاء الحركة، ويتوقف عند بدء تنقل جديد.',
    'حسّنا العودة إلى الصفحة المحفوظة واختيار الصفحات عند مستويات تكبير مختلفة.'
  ],
  es: [
    'Desplazamiento vertical más fluido en cuadernos largos, con el dedo y el lápiz en modo Mano.',
    'El modo Mano sigue deslizándose al levantar el lápiz, frena poco a poco y se detiene con un nuevo contacto.',
    'Añadimos iconos transparentes de la barra de tareas para Microsoft Store, en temas claros y oscuros.',
    'La página activa sigue el área visible con menos mediciones al desplazarse.',
    'Corregimos el parpadeo de páginas y los saltos inesperados al desplazarse rápido en vertical.',
    'La posición guardada de una pestaña ya no se interpreta como una nueva orden de salto.',
    'El arrastre con lápiz en modo Mano continúa cuando se descargan las páginas fuera de pantalla.',
    'Un contacto de palma rechazado ya no impide el deslizamiento del lápiz en modo Mano.',
    'Pausar antes de levantar el lápiz o cancelar el gesto no inicia el deslizamiento; una nueva navegación lo detiene.',
    'Mejoramos la vuelta a la página recordada y la selección de páginas con distintos niveles de zoom.'
  ],
  de: [
    'Flüssigeres vertikales Scrollen in langen Notizbüchern mit Finger und Stift im Handmodus.',
    'Nach dem Abheben gleitet der Handmodus weiter, wird langsam langsamer und stoppt bei neuem Kontakt.',
    'Transparente Taskleistensymbole für die Microsoft-Store-Version im hellen und dunklen Design ergänzt.',
    'Die aktive Seite folgt dem sichtbaren Bereich mit weniger Positionsmessungen beim Scrollen.',
    'Seitenflackern und unerwartete Sprünge beim schnellen vertikalen Scrollen behoben.',
    'Die gespeicherte Tab-Position wird nicht mehr als neuer Seitenwechsel interpretiert.',
    'Das Ziehen mit dem Stift im Handmodus läuft weiter, wenn unsichtbare Seiten entladen werden.',
    'Ein abgewiesener Handballenkontakt verhindert das Nachgleiten des Stifts nicht mehr.',
    'Eine Pause vor dem Abheben oder ein abgebrochener Vorgang startet kein Nachgleiten; neue Navigation stoppt es.',
    'Rückkehr zur gemerkten Seite und Seitenauswahl bei verschiedenen Zoomstufen verbessert.'
  ]
};

export const release1320 = Object.fromEntries(Object.entries(notes).map(([code, lines]) => [code,
  Object.fromEntries(lines.map((text, index) => [index < 4 ? `updateChangelog${index + 1}` : `updateFix${index - 3}`, text]))
]));
