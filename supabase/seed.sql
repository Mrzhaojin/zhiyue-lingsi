-- M2 / seed：公版书种子数据（可重复执行）
-- 版权说明：仅收录已进入公有领域的作品，source 字段标注许可与署名。

insert into public.tags (id, name, icon) values
  ('tag-classic', '#经典', '📖'),
  ('tag-english', '#英文原著', '🌍'),
  ('tag-essay', '#散文', '✍️')
on conflict (id) do nothing;

insert into public.books (id, title, author, category, difficulty, summary, recommended_heat, ai_reason, language, source) values
  (
    'book-hongloumeng',
    '红楼梦',
    '曹雪芹',
    '小说',
    '进阶',
    '中国古典长篇章回小说，以贾府兴衰写人情世态。此处仅收录公版开篇片段，用于阅读与赏析演示。',
    980,
    '适合练习人物关系梳理与叙事视角分析。',
    'zh',
    '{"type":"public-domain","title":"红楼梦","license":"public-domain","attribution":"曹雪芹（清）"}'::jsonb
  ),
  (
    'book-gatsby',
    'The Great Gatsby',
    'F. Scott Fitzgerald',
    '英文原著',
    '中级',
    '美国爵士时代的短篇长篇，以 Nick 的视角观察 Gatsby 的执念。英文公版，适合精读与长难句拆解。',
    860,
    '适合英文长句拆解与第一人称叙事分析。',
    'en',
    '{"type":"public-domain","title":"The Great Gatsby","license":"public-domain","attribution":"F. Scott Fitzgerald"}'::jsonb
  ),
  (
    'book-kuangren',
    '狂人日记',
    '鲁迅',
    '小说',
    '中级',
    '《呐喊》中的第一篇白话小说，以“狂人”视角写礼教与恐惧。鲁迅作品已进入公有领域。',
    900,
    '适合练习叙述者可靠性与象征解读。',
    'zh',
    '{"type":"public-domain","title":"狂人日记","license":"public-domain","attribution":"鲁迅"}'::jsonb
  )
on conflict (id) do nothing;

insert into public.chapters (id, book_id, ordinal, title, content) values
  (
    'chapter-hongloumeng-1',
    'book-hongloumeng',
    0,
    '第一回 甄士隐梦幻识通灵 贾雨村风尘怀闺秀',
    '此开卷第一回也。作者自云：因曾历过一番梦幻之后，故将真事隐去，而借“通灵”之说，撰此《石头记》一书也。故曰“甄士隐”云云。但书中所记何事何人？自又云：“今风尘碌碌，一事无成，忽念及当日所有之女子，一一细考较去，觉其行止见识，皆出于我之上。”'
  ),
  (
    'chapter-gatsby-1',
    'book-gatsby',
    0,
    'Chapter 1',
    'In my younger and more vulnerable years my father gave me some advice that I have been turning over in my mind ever since. “Whenever you feel like criticizing any one,” he told me, “just remember that all the people in this world have not had the advantages that you have had.”'
  ),
  (
    'chapter-kuangren-1',
    'book-kuangren',
    0,
    '一',
    '今天晚上，很好的月光。我不见他，已是三十多年；今天见了，精神分外爽快。才知道以前的三十多年，全是发昏；然而须十分小心。不然，那赵家的狗，何以看我两眼呢？我怕得有理。'
  )
on conflict (id) do nothing;

-- ---------- 扩充公版语料（M3 RAG v2 评测用） ----------
insert into public.books (id, title, author, category, difficulty, summary, recommended_heat, ai_reason, language, source) values
  ('book-lunyu', '论语', '孔子及弟子', '人文历史', '进阶', '儒家经典语录体，记录孔子及其弟子的言行，是理解中国传统思想的基础文本。', 940, '适合练习文言句读与义理归纳。', 'zh', '{"type":"public-domain","title":"论语","license":"public-domain","attribution":"孔子及弟子"}'::jsonb),
  ('book-jingyesi', '静夜思', '李白', '其他', '入门', '五言绝句，写旅居在外者望月思乡的瞬间，语言浅白而意境深远。', 800, '适合作为最短的意象分析样本。', 'zh', '{"type":"public-domain","title":"静夜思","license":"public-domain","attribution":"李白（唐）"}'::jsonb),
  ('book-chunxiao', '春晓', '孟浩然', '其他', '入门', '五言绝句，写春夜睡起后对花鸟风雨的感知，含蓄地表达惜春之情。', 780, '适合练习以景写情的解读。', 'zh', '{"type":"public-domain","title":"春晓","license":"public-domain","attribution":"孟浩然（唐）"}'::jsonb),
  ('book-dengguequelou', '登鹳雀楼', '王之涣', '其他', '入门', '五言绝句，由眼前山河写到更高远的视野，常被引用来表达进取精神。', 790, '适合讲空间层次与哲理升华。', 'zh', '{"type":"public-domain","title":"登鹳雀楼","license":"public-domain","attribution":"王之涣（唐）"}'::jsonb),
  ('book-pride', 'Pride and Prejudice', 'Jane Austen', '英文原著', '进阶', '英国乡村婚恋题材经典，以机智的对话与反讽写阶级、婚姻与自我认识。', 870, '适合英文反讽与人物对话分析。', 'en', '{"type":"public-domain","title":"Pride and Prejudice","license":"public-domain","attribution":"Jane Austen"}'::jsonb),
  ('book-walden', 'Walden', 'Henry David Thoreau', '英文原著', '进阶', '梭罗在瓦尔登湖畔独居两年的生活与思考记录，讨论简朴生活与自我实现。', 840, '适合英文议论性散文的精读。', 'en', '{"type":"public-domain","title":"Walden","license":"public-domain","attribution":"Henry David Thoreau"}'::jsonb),
  ('book-hamlet', 'Hamlet', 'William Shakespeare', '英文原著', '进阶', '莎士比亚悲剧代表作，围绕复仇、犹豫与生死展开，独白尤为经典。', 880, '适合英文诗歌体与独白分析。', 'en', '{"type":"public-domain","title":"Hamlet","license":"public-domain","attribution":"William Shakespeare"}'::jsonb),
  ('book-guxiang', '故乡', '鲁迅', '小说', '中级', '《呐喊》中的短篇小说，写归乡所见的人事变迁与隔膜，带有自省与悲悯。', 890, '适合练习叙述者情感与对比手法。', 'zh', '{"type":"public-domain","title":"故乡","license":"public-domain","attribution":"鲁迅"}'::jsonb),
  ('book-baicaoyuan', '从百草园到三味书屋', '鲁迅', '散文', '中级', '《朝花夕拾》中的回忆散文，对照童年乐园与私塾读书生活。', 850, '适合练习场景描写与对照结构。', 'zh', '{"type":"public-domain","title":"从百草园到三味书屋","license":"public-domain","attribution":"鲁迅"}'::jsonb),
  ('book-daodejing', '道德经', '老子', '人文历史', '进阶', '道家经典，以简短的韵文讨论道、名、无为与处世，影响深远。', 930, '适合文言短句与哲学概念解读。', 'zh', '{"type":"public-domain","title":"道德经","license":"public-domain","attribution":"老子"}'::jsonb)
on conflict (id) do nothing;

insert into public.chapters (id, book_id, ordinal, title, content) values
  ('chapter-lunyu-xueer', 'book-lunyu', 0, '学而第一', $$子曰：“学而时习之，不亦说乎？有朋自远方来，不亦乐乎？人不知而不愠，不亦君子乎？”曾子曰：“吾日三省吾身：为人谋而不忠乎？与朋友交而不信乎？传不习乎？”$$),
  ('chapter-lunyu-weizheng', 'book-lunyu', 1, '为政第二', $$子曰：“吾十有五而志于学，三十而立，四十而不惑，五十而知天命，六十而耳顺，七十而从心所欲，不逾矩。”子曰：“温故而知新，可以为师矣。”$$),
  ('chapter-jingyesi-1', 'book-jingyesi', 0, '全文', $$床前明月光，疑是地上霜。举头望明月，低头思故乡。$$),
  ('chapter-chunxiao-1', 'book-chunxiao', 0, '全文', $$春眠不觉晓，处处闻啼鸟。夜来风雨声，花落知多少。$$),
  ('chapter-dengguequelou-1', 'book-dengguequelou', 0, '全文', $$白日依山尽，黄河入海流。欲穷千里目，更上一层楼。$$),
  ('chapter-pride-1', 'book-pride', 0, 'Chapter 1', $$It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife. However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered as the rightful property of some one or other of their daughters.$$),
  ('chapter-walden-1', 'book-walden', 0, 'Where I Lived, and What I Lived For', $$I went to the woods because I wished to live deliberately, to front only the essential facts of life, and see if I could not learn what it had to teach, and not, when I came to die, discover that I had not lived. I did not wish to live what was not life, living is so dear; nor did I wish to practise resignation, unless it was quite necessary.$$),
  ('chapter-hamlet-1', 'book-hamlet', 0, 'Act 3, Scene 1', $$To be, or not to be, that is the question: Whether 'tis nobler in the mind to suffer The slings and arrows of outrageous fortune, Or to take arms against a sea of troubles And by opposing end them.$$),
  ('chapter-guxiang-1', 'book-guxiang', 0, '开头', $$我冒了严寒，回到相隔二千余里，别了二十余年的故乡去。时候既然是深冬；渐近故乡时，天气又阴晦了，冷风吹进船舱中，呜呜的响，从篷隙向外一望，苍黄的天底下，远近横着几个萧索的荒村，没有一些活气。$$),
  ('chapter-baicaoyuan-1', 'book-baicaoyuan', 0, '百草园', $$我家的后面有一个很大的园，相传叫作百草园。现在是早已并屋子一起卖给朱文公的子孙了，连那最末次的相见也已经隔了七八年，其中似乎确凿只有一些野草；但那时却是我的乐园。$$),
  ('chapter-daodejing-1', 'book-daodejing', 0, '第一章', $$道可道，非常道。名可名，非常名。无名天地之始；有名万物之母。故常无欲，以观其妙；常有欲，以观其徼。此两者，同出而异名，同谓之玄。玄之又玄，众妙之门。$$)
on conflict (id) do nothing;

-- 扩充后校验
select
  (select count(*) from public.books) as books,
  (select count(*) from public.chapters) as chapters;
