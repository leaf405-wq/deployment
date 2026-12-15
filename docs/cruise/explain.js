export const EXPLAIN = {
  feedback_sentiment: {
    zh: {
      lead: "这个目录回答：这句话在夸，还是在抱怨？它和客人打的推荐分，是不是同一边？下面的词可以点开。例子里的句子是为了手算，不是你表里的原句。",
      steps: [
        {
          h: "第 1 步 · 先看要用哪些列",
          p: "每一行是一份问卷。必须有 feedback.nps（0 到 10 的推荐分）、feedback.topic（客舱、餐饮、服务、岸上、登船这类主题）、feedback.comment_zh（中文原句）。\n\n英文原句 comment_en 可有可无。没有时，英文界面仍用中文原句去对英文词。NPS 不是数字的行整行跳过，不进入问卷数。",
        },
        {
          h: "第 2 步 · 把 NPS 分成三档",
          p: "[[nps]]先单独分组，不看句子。9 或 10 分记正向，0 到 6 分记负向，7 或 8 分记中性。\n\n例如 4 分是负向，8 分是中性，9 分是正向。这一档后面要和词表结果比较。",
        },
        {
          h: "第 3 步 · 词表只做「句子里有没有这个词」",
          p: "[[lexicon]]不理解整句话。中文正向词是：干净、整齐、热情、准时、推荐、安静、清楚、丰盛。中文负向词是：排队、吵、延误、偏冷、失望、拥挤、慢。出现一次加 1，同一个词出现两次仍只加 1。\n\n句子「客舱干净，但前台排队」。干净 +1，排队 +1，两边一样多，记中性。句子「又吵又慢」。吵 +1，慢 +1，没有正向词，记负向。句子「还行」一个列出的词都没有，也记中性。",
        },
        {
          h: "第 4 步 · 英文词只影响英文界面上的「词表结果」",
          p: "英文正向词：clean、quiet、neat、hearty、on time、clear。英文负向词：cold、noisy、queue、slow、delayed、crowded、disappointed。比较前整句转成小写，所以 Clean 和 clean 算同一个词。on time 必须连着出现。\n\n页面右上角是英文时，样本表里的词表结果用英文词。右上角是中文时，用中文词。",
        },
        {
          h: "第 5 步 · 一致比例只用中文词和 NPS 比",
          p: "一份问卷算「一致」，是指中文词表的正向、中性、负向，和 NPS 那一档相同。英文词不参与这个比例。\n\n例如中文词表是正向、NPS 是 9，一致。中文词表是正向、NPS 是 4，不一致。一致比例 = 一致的份数 / 有效问卷数。页面上的「与 NPS 分组一致」就是这个比例。",
        },
        {
          h: "第 6 步 · 三个大数字怎么来",
          p: "问卷数是 NPS 能读成数字的行数。正向、负向是中文词表的结果除以问卷数，不是 NPS 的结果。中性的份数在这两个百分比之外，所以正向加负向通常不到 100%。\n\n假设 10 份里 4 份正向、3 份负向、3 份中性。页面写正向 40.0%，负向 30.0%。",
        },
        {
          h: "第 7 步 · 分主题的彩条和右边的分数",
          p: "按 topic 把问卷分开。一条彩条的绿、灰、红，是这个主题里中文词表正向、中性、负向的人数占比，三段加起来是 100%。\n\n条右边的数字不是人数，是这个主题所有问卷 NPS 的平均数。主题按问卷数从多到少排。",
        },
        {
          h: "第 8 步 · 分数较低和分数较高",
          p: "全部有效问卷按 NPS 从小到大排。最低的 5 份和最高的 5 份被留下来，页面上各显示 4 份。这里的排序看的是分数，不是词表。\n\n所以你可能看到一句全是好词、分数却很低，或者一句没有列出的词、分数却很高。这正是词表和分数会不一致的地方。",
        },
        {
          h: "第 9 步 · 它没有在「学习」",
          p: "没有训练，没有权重，换一批问卷也不会自动增加新词。一句很生气但没用到列出的词，会被记成中性。\n\n要换词，只能改程序里的词表。导入别的 CSV 时，列名仍要是 nps、topic、comment_zh。",
        },
      ],
    },
    en: {
      lead: "This folder answers two questions: does the sentence praise or complain, and does that land on the same side as the recommendation score? Underlined terms open. The sample sentences below are for hand arithmetic, not rows from your file.",
      steps: [
        {
          h: "Step 1 · Which columns are read",
          p: "Each row is one survey. The folder needs feedback.nps (a score from 0 to 10), feedback.topic (cabin, dining, service, shore, boarding), and feedback.comment_zh (the Chinese sentence).\n\ncomment_en is optional. If it is missing, the English screen still runs the English word list on the Chinese sentence. A row whose NPS is not a number is skipped and is not part of the survey count.",
        },
        {
          h: "Step 2 · Sort NPS into three bands",
          p: "[[nps]] is banded on its own, before the sentence is read. Scores 9 and 10 are positive, 0 through 6 are negative, and 7 or 8 are neutral.\n\nA 4 is negative, an 8 is neutral, a 9 is positive. That band is what the word list is compared with later.",
        },
        {
          h: "Step 3 · The word list only asks whether a word is present",
          p: "The [[lexicon]] does not read the meaning of the sentence. Chinese positive words: 干净, 整齐, 热情, 准时, 推荐, 安静, 清楚, 丰盛. Chinese negative words: 排队, 吵, 延误, 偏冷, 失望, 拥挤, 慢. Each listed word adds 1 once, even if it appears twice.\n\nIn 「客舱干净，但前台排队」, 干净 adds 1 and 排队 adds 1. The counts match, so the result is neutral. In 「又吵又慢」, two negative words and no positive word, the result is negative. 「还行」 matches nothing, so it is also neutral.",
        },
        {
          h: "Step 4 · English words affect only the English word-list column",
          p: "English positive words: clean, quiet, neat, hearty, on time, clear. English negative words: cold, noisy, queue, slow, delayed, crowded, disappointed. The sentence is lower-cased first, so Clean counts as clean. The phrase on time has to appear as those two words in a row.\n\nWith EN selected, the sample table uses the English list. With 中文 selected, it uses the Chinese list.",
        },
        {
          h: "Step 5 · The agreement rate uses the Chinese list against NPS",
          p: "A survey agrees when the Chinese word-list result and the NPS band are the same side: positive, neutral, or negative. The English list is not part of this rate.\n\nChinese positive with NPS 9 agrees. Chinese positive with NPS 4 does not. The rate is agreeing surveys divided by surveys with a numeric NPS. That is the card named “Matches the NPS band”.",
        },
        {
          h: "Step 6 · Where the three headline numbers come from",
          p: "Surveys is the count of rows with a numeric NPS. Positive and negative are the Chinese word-list results divided by that count, not the NPS bands. Neutral sits outside those two shares, so positive plus negative is usually under 100%.\n\nIf 4 of 10 surveys are positive, 3 negative, and 3 neutral, the page shows positive 40.0% and negative 30.0%.",
        },
        {
          h: "Step 7 · The topic bars and the number at the right",
          p: "Surveys are grouped by topic. Green, gray, and red are the shares of Chinese positive, neutral, and negative results inside that topic. The three shares add to 100%.\n\nThe number at the right is not a headcount. It is the average NPS of that topic. Topics are ordered from the most surveys to the fewest.",
        },
        {
          h: "Step 8 · Lower scores and higher scores",
          p: "All usable surveys are sorted by NPS. The lowest 5 and the highest 5 are kept, and the page shows 4 of each. The sort uses the score, not the word list.\n\nYou can therefore see a sentence full of praise words with a low score, or a sentence with none of the listed words and a high score. That gap is what the agreement rate is measuring.",
        },
        {
          h: "Step 9 · Nothing is trained",
          p: "There are no weights and no new words after you import another file. An angry sentence that avoids the listed words is recorded as neutral.\n\nChanging the vocabulary means changing the lists in the program. Another CSV still needs columns named nps, topic, and comment_zh.",
        },
      ],
    },
  },
  genai_forcast: {
    zh: {
      lead: "这个目录把每个还没出发的航次写成一句固定的话。空位填数字。目录名里的 forcast 是文件夹原名，这里不调用文本模型。取消状态为「已取消」的预订不计数。",
      steps: [
        {
          h: "第 1 步 · 它不是在写新句子",
          p: "句子的骨架是写好的：哪艘船、哪一天出发、去哪里、订了多少舱、可售多少舱、当前[[occupancy]]、离出发还有多少天、这个天数档的历史[[pace]]、回推上座率、已订舱的平均票价、这个航次问卷的 NPS 平均。\n\n换语言只换骨架里的中文或英文，不重新「想」一句。没有网络请求，也没有文本模型。",
        },
        {
          h: "第 2 步 · 截止日决定谁已经出发",
          p: "[[cutoff]]取三列里的最大日期：预订表的 book_date、问卷表的 survey_date、媒介表的 week_start。出发日不参加。如果把出发日算进去，一份已经印好的未来航次会被当成已经发生。\n\n出发日晚于截止日的航次，才出现在这一页。出发日在截止日当天或更早的，算已出发，只用来准备历史节奏，不写成句子。",
        },
        {
          h: "第 3 步 · 当前上座率",
          p: "一个航次的已订舱数 = 预订表里 sailing_id 对得上、且状态不是已取消的行数。[[cabin]]是 sailing.cabin_capacity。当前上座率 = 已订舱数 / 可售舱位。\n\n例如可售 200 舱，未取消 80 笔，当前上座率是 40.0%。可售舱位是文件里的可售数，不是这艘船的全部舱位。",
        },
        {
          h: "第 4 步 · 提前天数，以及对上哪一档",
          p: "提前天数 = 出发日减截止日，按整天计算。历史节奏只做了 9 个档：出发前 0、15、30、45、60、90、120、150、180 天。未来航次用离自己提前天数最近的那一档。\n\n例如还剩 28 天，30 天档差 2 天，15 天档差 13 天，用 30 天档。这些天数都是整数，两档正中间落不到整数上，所以不会出现「两边一样近」。",
        },
        {
          h: "第 5 步 · 历史节奏是已出发航次的中位数",
          p: "对每一个已出发、并且可售舱位大于 0 的航次，数「预订日不晚于出发日减这一档天数」的未取消预订，再除以可售舱位。把这些比例从小到大排，取最靠近正中间的一个。个数是偶数时，取中间两个里偏后的那个，不是两个的平均数。\n\n例如三个已出发航次在「出发前 30 天」分别订到了 20%、40%、90%。排好后中间是 40%，这一档的历史节奏就是 40%。页面底部「舱位需求」里有每一档的中位数；这一页只把用到的那一档写进句子。",
        },
        {
          h: "第 6 步 · 回推最终上座率",
          p: "回推上座率 = 当前上座率 / 这一档的历史节奏，再封顶 99%。意思是：过去的船在这个时候通常才订到历史节奏那么多；如果现在已经订得比那个快，最终就按这个倍数放大。\n\n例如当前 50%，历史节奏 40%，50 / 40 = 125%，封顶后写成 99.0%。当前 20%，历史节奏 40%，回推是 50.0%。历史节奏低于 8%，或者根本没有已出发航次可以算这一档，句子里不回推，改写「历史节奏低于 8%，不回推最终上座率」。",
        },
        {
          h: "第 7 步 · 平均票价和 NPS 只是附在句子上",
          p: "平均票价 = 这个航次未取消预订的 fare_cny 加总，再除以笔数。船上消费不加进这句。没有票价列时，句子里的票价是空的。\n\nNPS 均值 = 问卷表里同一 sailing_id 的 nps 平均。这个航次一份问卷都没有，就写 —。这两个数不参与回推。",
        },
        {
          h: "第 8 步 · 和「舱位需求」是同一套数",
          p: "下拉里的 demand_forecast 用的是同一个截止日、同一套节奏、同一个回推公式，只是改成表格和条形。这里改成一段话，是为了照着文件夹的名字把数字念出来。\n\n截止日之后如果没有航次，页面只写「截止日之后没有航次」，不编一句。",
        },
      ],
    },
    en: {
      lead: "This folder writes one fixed sentence for each sailing that has not departed. The blanks are filled with numbers. The folder name keeps the spelling forcast. No text model is called. A booking whose status is cancelled is left out.",
      steps: [
        {
          h: "Step 1 · The sentences are not newly written",
          p: "The skeleton is fixed: ship, departure date, destination, cabins booked, sellable cabins, current [[occupancy]], days ahead, historical [[pace]] at that bucket, projected occupancy, average booked fare, and mean NPS for that sailing.\n\nChanging language only swaps the Chinese and English skeleton. Nothing is generated, and no request is sent.",
        },
        {
          h: "Step 2 · The cutoff decides which sailings have already left",
          p: "The [[cutoff]] is the latest of three dates: book_date, survey_date, and week_start. Departure dates are not included. If they were, a future sailing already printed on the sailing table would look like history.\n\nOnly sailings whose departure is after the cutoff become sentences. Sailings that depart on or before the cutoff are history. They supply the pace and are not written out.",
        },
        {
          h: "Step 3 · Current occupancy",
          p: "Booked cabins are booking rows with the same sailing_id whose status is not cancelled. [[cabin]] is sailing.cabin_capacity. Current occupancy is booked cabins divided by sellable cabins.\n\n200 sellable cabins and 80 non-cancelled bookings is 40.0%. The capacity in the file is the sellable block, not every cabin on the ship.",
        },
        {
          h: "Step 4 · Days ahead, and which bucket that hits",
          p: "Days ahead is the departure date minus the cutoff, in whole days. Pace is stored in nine buckets: 0, 15, 30, 45, 60, 90, 120, 150, and 180 days before departure. A future sailing uses the bucket closest to its own days ahead.\n\nWith 28 days left, 30 is 2 days away and 15 is 13 days away, so the 30-day bucket is used. The midpoints between these buckets fall on halves, not whole days, so two buckets are never equally close.",
        },
        {
          h: "Step 5 · Historical pace is a median of sailed departures",
          p: "For each sailed departure with sellable cabins above zero, count non-cancelled bookings whose book date is on or before departure minus the bucket, then divide by sellable cabins. Sort those ratios and take the one nearest the middle. With an even count, that is the later of the two middle values, not their average.\n\nIf three sailed departures were 20%, 40%, and 90% booked at 30 days out, the middle value is 40%. That is the pace for the 30-day bucket. The Cabin demand folder prints every bucket. This folder writes only the bucket the sentence uses.",
        },
        {
          h: "Step 6 · Projected occupancy",
          p: "Projected occupancy is current occupancy divided by the historical pace of that bucket, then capped at 99%. The reading is: past sailings had usually reached only that pace by this day; if this sailing is ahead of that pace, scale the final occupancy by the same ratio.\n\nCurrent 50% and pace 40% gives 125%, which is written as 99.0%. Current 20% and pace 40% gives 50.0%. If the pace is under 8%, or there is no sailed departure for that bucket, the sentence says the final occupancy is not projected.",
        },
        {
          h: "Step 7 · Fare and NPS are only attached to the sentence",
          p: "Average fare is the sum of fare_cny on non-cancelled bookings for that sailing, divided by the number of those bookings. Onboard spend is not in this sentence. With no fare column, the fare blank is empty.\n\nMean NPS is the average nps on surveys with the same sailing_id. No surveys produces a dash. Neither number enters the projection.",
        },
        {
          h: "Step 8 · Cabin demand uses the same numbers",
          p: "demand_forecast uses the same cutoff, the same pace, and the same projection, laid out as a table and bars. This folder turns those numbers into a sentence so the folder name has something to read.\n\nIf no sailing departs after the cutoff, the page says so and does not invent a sentence.",
        },
      ],
    },
  },
  demand_forecast: {
    zh: {
      lead: "这个目录回答：还没出发的航次，按过去的预订进度，最终可能订到几成。它和「航次说明」用同一套数，这里把公式摊开。取消的预订不计数。",
      steps: [
        {
          h: "第 1 步 · 需要哪些列",
          p: "航次表要有 sailing_id、depart_date、cabin_capacity。预订表要有 sailing_id、book_date。状态列有的话，已取消会被拿掉。晚数、票价、船名、目的地只用于展示，不参与回推。\n\n缺上面那些列时，页面只列出缺的字段名，不补一个上座率。",
        },
        {
          h: "第 2 步 · 先分已出发和未出发",
          p: "[[cutoff]]是预订日、问卷日、媒介周起始日里的最大日期。出发日不参与。示例文件的截止日常见是 2025-10-12，你换了 CSV，这个日期会变。\n\ndepart_date 晚于截止日：未来航次，画在条形图里。当天或更早：已出发，只用来计算[[pace]]。页面上的「12 个已出发航次」这类字，是后一组的个数。",
        },
        {
          h: "第 3 步 · 当前上座率就是现在订到了多少",
          p: "[[occupancy]] = 该航次未取消预订笔数 / cabin_capacity。这是条形图和表里「当前」一列。\n\n可售 100、已订 35，当前是 35.0%。可售舱位写成 0 或空，这个航次的上座率不算。",
        },
        {
          h: "第 4 步 · 九个天数档在问「那时订到了几成」",
          p: "档是出发前 0、15、30、45、60、90、120、150、180 天。对一个已出发航次，把出发日往前推这么多天，得到一个界限日。预订日在界限日当天或更早的，才算「那时已经订了」。\n\n例如出发日 2025-08-01，30 天档的界限日是 2025-07-02。7 月 2 日及之前下的单计入，7 月 3 日的不计入。再除以可售舱位，得到这个航次在这一档的比例。",
        },
        {
          h: "第 5 步 · 一档一个中位数",
          p: "把所有已出发航次在同一档的比例放在一起，从小到大排序，取最靠近正中间的一个。偶数个时取中间两个里偏后的那个。没有已出发航次时，这一档是空的。\n\n表「已出发航次的节奏中位数」就是这九个中位数。0 天档接近开航当天的上座率，180 天档是开航前半年就已经订到的比例，通常更小。",
        },
        {
          h: "第 6 步 · 未来航次选最近的档",
          p: "提前天数 = 出发日 − 截止日。九个档里谁和这个天数差得最少，就用谁。\n\n还剩 100 天：90 天档差 10，120 天档差 20，用 90。还剩 0 天不会出现在未来航次里，因为出发日已经不晚于截止日了。",
        },
        {
          h: "第 7 步 · 用除法回推，并且封顶",
          p: "最终[[occupancy]] = 当前上座率 / 选中档的历史节奏，最大写成 99%。历史节奏不到 8%（含正好低于 0.08），这一行的回推留空，条形图按 0 画，格子里是 —。\n\n手算：当前 42%，30 天档历史节奏 60%。42 / 60 = 70%，回推 70.0%。当前 80%，历史节奏 50%。80 / 50 = 160%，封顶为 99.0%。当前已经是 0，回推也是 0。",
        },
        {
          h: "第 8 步 · 这个除法在假设什么",
          p: "它假设剩下的日子会按过去的速度把缺口补上，而且现在订得更快的船，最后也会按同样的倍数更高。它不看价格、不看航区、不看还剩多少天里的促销。\n\n当前上座率数的是全部未取消预订。节奏只数预订日不晚于界限日的那些。所以「当前」和「历史节奏」的口径差在预订日，不是差在取消。",
        },
        {
          h: "第 9 步 · 条形图怎么读",
          p: "每根条是一个未来航次的回推上座率，不是当前上座率。空的回推画成 0。表从左到右是出发日、船、目的地、提前天数、当前、历史节奏、回推上座率。\n\n航次说明里的那句话，填的就是这一行的这些格子。",
        },
      ],
    },
    en: {
      lead: "This folder answers how full a sailing that has not departed may end up, if it follows the booking speed of sailings that already left. Sailing notes uses the same numbers and writes them as sentences. Cancelled bookings are left out.",
      steps: [
        {
          h: "Step 1 · Which columns are required",
          p: "The sailing table needs sailing_id, depart_date, and cabin_capacity. The booking table needs sailing_id and book_date. If a status column exists, cancelled rows are removed. Nights, fare, ship, and destination are displayed only.\n\nIf those required columns are missing, the page lists the field names and does not fill in an occupancy.",
        },
        {
          h: "Step 2 · Split sailed departures from future ones",
          p: "The [[cutoff]] is the latest book_date, survey_date, or week_start. Departure dates are not part of it. On the example files the cutoff is often 2025-10-12. Another CSV moves that date.\n\nA departure after the cutoff is a future sailing and is drawn as a bar. A departure on or before the cutoff is history and is used only for [[pace]]. The line that says how many sailed departures were used is the size of that second group.",
        },
        {
          h: "Step 3 · Current occupancy is what is on the books now",
          p: "[[occupancy]] is the sailing's non-cancelled booking rows divided by cabin_capacity. That is the Current column.\n\n35 bookings and 100 sellable cabins is 35.0%. A capacity of zero or blank leaves occupancy unset for that sailing.",
        },
        {
          h: "Step 4 · Nine day buckets ask how full the ship was then",
          p: "The buckets are 0, 15, 30, 45, 60, 90, 120, 150, and 180 days before departure. For a sailed departure, subtract the bucket from the departure date. Bookings on or before that limit count as already booked at that time.\n\nA departure on 2025-08-01 has a 30-day limit of 2025-07-02. A booking on 2 July counts. A booking on 3 July does not. Divide the count by sellable cabins.",
        },
        {
          h: "Step 5 · One median per bucket",
          p: "Collect the ratio for every sailed departure in that bucket, sort them, and take the value nearest the middle. With an even count, take the later of the two middle values. A bucket with no sailed departures is empty.\n\nThe table titled with the median pace is those nine medians. The 0-day bucket is close to occupancy on departure day. The 180-day bucket is how full ships already were half a year out, and it is usually smaller.",
        },
        {
          h: "Step 6 · A future sailing picks the nearest bucket",
          p: "Days ahead is the departure date minus the cutoff. The bucket with the smallest gap to that number is the one used.\n\nWith 100 days left, 90 is 10 days away and 120 is 20 days away, so 90 is used. A future sailing does not have 0 days ahead, because that departure would no longer be after the cutoff.",
        },
        {
          h: "Step 7 · Divide, then cap",
          p: "Projected [[occupancy]] is current occupancy divided by the historical pace of the chosen bucket, capped at 99%. If the pace is under 8% (strictly below 0.08), the projection is left blank. The bar is drawn as 0 and the cell is a dash.\n\nBy hand: current 42% and a 30-day pace of 60% gives 70.0%. Current 80% and pace 50% gives 160%, written as 99.0%. A current occupancy of 0 projects to 0.",
        },
        {
          h: "Step 8 · What the division assumes",
          p: "It assumes the remaining days fill the ship at the historical speed, and that a sailing which is ahead now stays ahead by the same ratio. It does not look at price, region, or a promotion still to come.\n\nCurrent occupancy counts every non-cancelled booking. Pace counts only bookings whose book date is on or before the limit. The gap between those two columns is the book date, not the cancellation rule.",
        },
        {
          h: "Step 9 · How to read the bars",
          p: "Each bar is a future sailing's projected occupancy, not its current occupancy. A blank projection is drawn as zero. The table columns are departure, ship, destination, days ahead, current, historical pace, and projected occupancy.\n\nThe sentence in Sailing notes is this same row, written out.",
        },
      ],
    },
  },
  churn_ltv: {
    zh: {
      lead: "这个目录做两件事：哪些客人可以算作[[churn]]，以及按一个全船共用的[[repurchase]]，把[[ltv]]再往后续三年。取消的预订不进入消费，也不算一次。例子里的金额是为了手算。",
      steps: [
        {
          h: "第 1 步 · 先把每个客人的订单收拢",
          p: "客人表、预订表、航次表靠 guest_id 和 sailing_id 对上。一笔未取消预订的消费 = fare_cny + onboard_cny。缺船上消费列时，船上消费当 0。次数按未取消预订的行数，包含已经确认、还没出发的航次。\n\n一次都没有未取消预订的客人不进入后面的表。一次都没在截止日前出发的客人也不进入，即使他订了未来的航次。",
        },
        {
          h: "第 2 步 · 300 天这条线",
          p: "[[cutoff]]仍是预订日、问卷日、媒介周起始日的最大值。从截止日往回 300 天，得到分界日。示例截止日若是 2025-10-12，分界日是 2024-12-16。换文件，这两个日期一起变。\n\n只看已经出发的航次（出发日 ≤ 截止日）。第一次出发晚于分界日的客人，坐船还不满 300 天，不判断流失，也不进入「可判断人数」。第一次出发在分界日当天或更早的，才可以判断。",
        },
        {
          h: "第 3 步 · 怎样算流失",
          p: "可以判断的客人里，最近一次已出发的日期仍在分界日当天或更早，记为流失。最近 300 天里出发过，就不是流失。\n\n手算：截止日 2025-10-12，分界日 2024-12-16。客人甲第一次 2024-06-01、最近一次 2024-11-01，两次都早于分界日，流失。客人乙最近一次 2025-03-01，晚于分界日，不流失。客人丙第一次是 2025-08-01，晚于分界日，不判断。",
        },
        {
          h: "第 4 步 · 流失比例的分母不是全部客人",
          p: "流失比例 = 流失人数 / 可判断人数。第一次出发还不满 300 天的人既不在分子，也不在分母。\n\n按等级再分一次：每个[[loyalty]]等级用自己的可判断人数做分母。等级直接读客人表，这一页不按出行次数重算蓝卡、银卡、金卡、黑卡。页面下方那张表就是各等级的可判断人数和流失比例。",
        },
        {
          h: "第 5 步 · 复购率 r 是全船一个数",
          p: "看截止日所在的公历年。示例 2025-10-12 就是 2025 年。分母：上一个公历年里有过已出发航次的客人。分子：这些人里，本年有未取消预订的人数。本年包含已确认、尚未出发的航次。\n\n例如 2024 年出发过的有 100 人，其中 40 人在 2025 年有未取消的出发日，r = 40%。没有上一年的客人时，r = 0。这个 r 给每一个客人共用，不是这个人自己的概率。",
        },
        {
          h: "第 6 步 · 客单价",
          p: "客单价 = 该客人的历史消费 / 未取消预订次数。历史消费已经包含还没出发的订单。次数也包含那些订单。\n\n例如两笔订单，票价 3000 和 5000，船上消费 200 和 0。消费是 8200，次数是 2，客单价是 4100。",
        },
        {
          h: "第 7 步 · 三年折算",
          p: "三年折算 = 客单价 ×（r + r² + r³）。第一年期望再来一次，乘 r；第二年再乘一个 r；第三年再乘一个 r。三年之后不再加。\n\nr = 0.5、客单价 4100 时，r + r² + r³ = 0.5 + 0.25 + 0.125 = 0.875。三年折算 = 4100 × 0.875 = 3587.5，页面会四舍五入成元。r = 0 时，三年折算是 0。",
        },
        {
          h: "第 8 步 · 合计，以及表格里的「未流失」",
          p: "合计 = 历史消费 + 三年折算。已经订了还没出发的票款留在历史消费里，不会在三年折算里再加一遍。三年折算是「按 r 假设以后还会再买」的另加一笔。\n\n页面列出合计最高的 8 位。指标卡上的合计是所有进入计算的客人的合计中位数，不是这 8 位的平均。表格最后一列：流失写流失；不流失、以及根本不判断的人，都写未流失。所以这一列不能拿来重算上面的流失比例。",
        },
        {
          h: "第 9 步 · 这不是每个人的预测",
          p: "流失只看最近一次出发离截止日是否超过 300 天，不看投诉、等级、价格。一个已经流失的客人，三年折算仍用全船的 r，不会因为他流失就改成 0。\n\n未来已确认的航次不改变流失判断（判断只用已出发的日期），但会提高复购率的分子，也会进入他的历史消费。",
        },
      ],
    },
    en: {
      lead: "This folder does two jobs: who counts as [[churn]], and how a single ship-wide [[repurchase]] rate is turned into three more years of [[ltv]]. Cancelled bookings add neither spend nor a trip. The amounts below are for hand arithmetic.",
      steps: [
        {
          h: "Step 1 · Gather each guest's bookings",
          p: "Guest, booking, and sailing tables meet on guest_id and sailing_id. Spend on one non-cancelled booking is fare_cny plus onboard_cny. If the onboard column is missing, onboard spend is 0. The trip count is the number of non-cancelled booking rows, including confirmed sailings that have not departed.\n\nA guest with no non-cancelled booking is left out. A guest who has not departed on or before the cutoff is also left out, even with a future booking.",
        },
        {
          h: "Step 2 · The 300-day line",
          p: "The [[cutoff]] is still the latest booking date, survey date, or media week. Go back 300 days. If the cutoff is 2025-10-12, the line is 2024-12-16. Another file moves both dates together.\n\nOnly sailings that have departed (departure on or before the cutoff) are used here. A guest whose first departure is after the line has been a guest for under 300 days, is not judged, and is not in the base count. A guest whose first departure is on or before the line can be judged.",
        },
        {
          h: "Step 3 · Who is churned",
          p: "Among guests who can be judged, the guest is churned when the latest departed sailing is still on or before the line. A departure inside the last 300 days means not churned.\n\nWith cutoff 2025-10-12 and line 2024-12-16: guest A sailed on 2024-06-01 and 2024-11-01, both before the line, so churned. Guest B's latest departure is 2025-03-01, after the line, so not churned. Guest C's first departure is 2025-08-01, after the line, so not judged.",
        },
        {
          h: "Step 4 · The churn share is not all guests",
          p: "The share is churned guests divided by guests who can be judged. People whose first cruise was under 300 days ago are in neither the numerator nor the denominator.\n\nThe same split is repeated by [[loyalty]] tier, each tier using its own judged guests as the denominator. The tier is read from the guest file. This folder does not recompute blue, silver, gold, or black from trip counts. The table under the cards is that split.",
        },
        {
          h: "Step 5 · Repurchase rate r is one number for the whole file",
          p: "Take the calendar year of the cutoff. 2025-10-12 means 2025. The base is guests who departed in the previous calendar year. The numerator is how many of those guests have a non-cancelled departure in the cutoff year, including confirmed sailings that have not left.\n\nIf 100 guests sailed in 2024 and 40 of them have a non-cancelled 2025 departure, r is 40%. If nobody sailed in the previous year, r is 0. Every guest then uses this same r. It is not that guest's own chance.",
        },
        {
          h: "Step 6 · Average order value",
          p: "Average order value is that guest's past spend divided by the number of non-cancelled bookings. Past spend already includes bookings that have not departed. So does the count.\n\nTwo bookings with fares 3,000 and 5,000 and onboard spend 200 and 0 give spend 8,200, two trips, and an average order value of 4,100.",
        },
        {
          h: "Step 7 · The three-year continuation",
          p: "Continuation = average order value × (r + r² + r³). Year one is another order times r, year two times r again, year three times r again. Nothing is added after year three.\n\nWith r = 0.5 and average order value 4,100, r + r² + r³ = 0.5 + 0.25 + 0.125 = 0.875. The continuation is 4,100 × 0.875 = 3,587.5, shown rounded to yuan. If r is 0, the continuation is 0.",
        },
        {
          h: "Step 8 · The total, and the word “not churned” in the table",
          p: "Total = past spend + continuation. A fare already booked for a future sailing stays inside past spend. It is not added a second time inside the continuation. The continuation is an extra amount that assumes more purchases at rate r.\n\nThe page lists the 8 highest totals. The total on the cards is the median total of every guest who entered the calculation, not the average of those 8. In the last column, churned guests are marked churned. Everyone else, including guests who were not judged, is marked not churned. That column cannot be used to rebuild the churn share.",
        },
        {
          h: "Step 9 · This is not a forecast for one person",
          p: "Churn looks only at whether the latest departure is more than 300 days before the cutoff. It does not look at complaints, tier, or price. A churned guest still receives the ship-wide r. The continuation is not set to 0 because the guest churned.\n\nA confirmed future sailing does not change the churn judgment, because that judgment uses departed dates only. It can raise the repurchase numerator, and it does enter that guest's past spend.",
        },
      ],
    },
  },
  customer_segmentation: {
    zh: {
      lead: "这个目录把有过未取消预订的客人，按固定顺序放进六组[[segment]]。每个人只进一组。先套上的规则赢，后面的规则不再看。这不是聚类，没有距离，也没有自动找群。",
      steps: [
        {
          h: "第 1 步 · 谁参加分组",
          p: "至少有一笔未取消预订的客人才参加。消费 = 各笔 fare_cny + onboard_cny 的和。次数 = 未取消预订的行数，含尚未出发的。\n\n没有预订的客人不进任何一组，也不进入「人数」那个指标。",
        },
        {
          h: "第 2 步 · 先准备两个门槛",
          p: "75 分位消费：把参加分组的客人的消费从小到大排，取大约四分之三位置上的那一个。具体是第 round(0.75 × (人数 − 1)) 个（从 0 数）。不是「比 75% 的人高」的插值，就是排好后最靠近那个位置的一个数。\n\n沉默线：[[cutoff]]往回 365 天。截止日若是 2025-10-12，沉默线是 2024-10-12。最近一次出发（含尚未出发的那次，如果它是唯一的一次）不晚于这条线，才有资格进「沉默首航」。",
        },
        {
          h: "第 3 步 · 规则 1：促销团客",
          p: "同时满足三点：只有 1 次预订；渠道是旅行社或 OTA（英文 agency、ota 也认）；这一笔带促销代码。\n\n只有 1 次，所以他不会同时又是「至少 2 次」的那两组。渠道或促销代码缺一，就落到后面的规则。",
        },
        {
          h: "第 4 步 · 规则 2：家庭重复",
          p: "同一[[household]]在客人表里至少有 2 行，并且这个人自己至少有 2 次未取消预订。家庭人数按客人表的行数，包括这个编号下从没订过的人。\n\n一个客人如果既像高消费、又符合家庭重复，停在这一组，不会再进高消费重复。没有家庭编号的客人过不了这一条。",
        },
        {
          h: "第 5 步 · 规则 3：高消费重复",
          p: "至少 2 次预订，并且消费不低于第 2 步的 75 分位。消费刚好等于这个数，也进入。\n\n只坐过 1 次、消费很高的人，不进这一组。他继续往下看。",
        },
        {
          h: "第 6 步 · 规则 4 和规则 5：两种首航",
          p: "沉默首航：恰好 1 次，且这一次的出发日不晚于沉默线。高舱首航：恰好 1 次，舱型是阳台或套房（英文 balcony、suite 也认），而且没有被前面的规则拿走。\n\n先检查沉默，再检查高舱。一次很久以前的阳台房，进沉默首航，不进高舱首航。一次最近的阳台房，出发日晚于沉默线，进高舱首航。一次最近的内舱，两条都不是。",
        },
        {
          h: "第 7 步 · 规则 6：常规",
          p: "前面五条都没接住的人，进入常规。例如坐过 2 次但消费低于 75 分位、又不是两人家庭；或者只坐过 1 次、内舱、出发日还很近、也没有促销团的条件。\n\n六组的人数加起来，等于有未取消预订的客人数。条形图的长度就是各组人数。",
        },
        {
          h: "第 8 步 · 表里的人均消费和次数",
          p: "人均消费 = 这一组的消费总和 / 这一组人数。次数那一列是这一组的平均预订次数，可以是 1.20 这种小数。\n\n组按规则顺序排，不按人数排。某一组如果一个人都没有，这一行不出现。",
        },
        {
          h: "第 9 步 · 换一批人，门槛会动",
          p: "75 分位是从当前导入的客人里算出来的。导入另一份 CSV，高消费那条线会变，同一个人可能换组。沉默线也随截止日移动。\n\n规则顺序是写死的。要让「高消费」优先于「家庭」，必须改程序里的判断顺序，页面上不能拖动。",
        },
      ],
    },
    en: {
      lead: "This folder places every guest who has a non-cancelled booking into one of six [[segment]]s. The rules run in a fixed order. The first rule that fits keeps the guest. Later rules are not tried. This is not clustering: there is no distance and no search for groups.",
      steps: [
        {
          h: "Step 1 · Who is grouped",
          p: "A guest needs at least one non-cancelled booking. Spend is the sum of fare_cny plus onboard_cny. Trips are non-cancelled booking rows, including sailings that have not departed.\n\nA guest with no booking is in no group and is not part of the guest count on the card.",
        },
        {
          h: "Step 2 · Two thresholds are prepared first",
          p: "The 75th percentile spend sorts the grouped guests' spend and takes the value about three quarters of the way along. The index is round(0.75 × (count − 1)), counting from zero. It is that nearby value, not an interpolated point.\n\nThe silent line is 365 days before the [[cutoff]]. If the cutoff is 2025-10-12, the line is 2024-10-12. Silent first cruise requires the one departure, including a future one if that is the only trip, to be on or before this line.",
        },
        {
          h: "Step 3 · Rule 1: promo group",
          p: "All three must hold: exactly one booking, the channel is agency or OTA (旅行社 and OTA count too), and that booking has a promo code.\n\nOne booking means this guest cannot also match the rules that need two bookings. Missing the channel or the promo code drops the guest through to a later rule.",
        },
        {
          h: "Step 4 · Rule 2: repeat family",
          p: "The same [[household]] has at least two rows on the guest table, and this guest has at least two non-cancelled bookings. Household size counts rows on the guest table, including people under that id who never booked.\n\nA guest who also looks like a high spender stops here and does not become high-spend repeat. A guest with no household id cannot pass this rule.",
        },
        {
          h: "Step 5 · Rule 3: high-spend repeat",
          p: "At least two bookings, and spend at or above the 75th percentile from step 2. Equal to that number still enters.\n\nA guest with one very expensive booking does not enter. That guest continues down the list.",
        },
        {
          h: "Step 6 · Rules 4 and 5: two kinds of first cruise",
          p: "Silent first cruise: exactly one booking, and that departure is on or before the silent line. High-cabin first cruise: exactly one booking, the cabin is balcony or suite (阳台 and 套房 count too), and an earlier rule did not take the guest.\n\nSilent is tested before high cabin. One old balcony cruise becomes silent first cruise, not high-cabin. One recent balcony cruise, departing after the silent line, becomes high-cabin. One recent inside cabin matches neither.",
        },
        {
          h: "Step 7 · Rule 6: regular",
          p: "Anyone the first five rules did not catch is regular. That includes two bookings below the 75th percentile outside a two-person household, and one recent inside cabin with no promo-group match.\n\nThe six counts add up to the number of guests with a non-cancelled booking. The bar lengths are those counts.",
        },
        {
          h: "Step 8 · Spend per guest and trips in the table",
          p: "Spend per guest is the group's total spend divided by the group's guest count. The trips column is the group's average number of bookings, so 1.20 is possible.\n\nGroups stay in rule order, not in order of size. A group with nobody in it is omitted.",
        },
        {
          h: "Step 9 · A new file moves the thresholds",
          p: "The 75th percentile is computed from the guests in the current import. Another CSV moves the high-spend line, and the same person can change groups. The silent line moves with the cutoff.\n\nThe rule order is fixed in the program. Putting high spend ahead of family means changing that order. It cannot be dragged on the page.",
        },
      ],
    },
  },
  redkite_pricing: {
    zh: {
      lead: "这个目录看同一航区里，每晚票价更高的已出发航次，上座率是不是更低。文件夹名是 redkite_pricing。它只对照已经出发的航次，不给未来航次标一个建议价。取消的预订不计数。",
      steps: [
        {
          h: "第 1 步 · 一个航次先变成两个数",
          p: "只留下出发日不晚于[[cutoff]]、未取消预订至少 8 笔、晚数大于 0、可售舱位大于 0 的航次。每晚票价 = 这些预订的 fare_cny 平均 / 晚数。上座率 = 预订笔数 / cabin_capacity。\n\n例如 10 笔预订，票价平均 6000 元，航程 4 晚，每晚票价 1500 元。订了 180 笔、可售 200，上座率 90%。船上消费不进入票价。",
        },
        {
          h: "第 2 步 · 按航区分开",
          p: "日本、韩国、东南亚、沿岸各自一组。某一区里通过第 1 步的航次少于 6 个，这一行写「少于 6 个航次，不分组」，不比较高低价，也不算斜率。\n\n航区来自航次表的 region。没有航区的行会挤在同一个空白名字下。",
        },
        {
          h: "第 3 步 · 按每晚票价切成两半",
          p: "这一区的航次按每晚票价从低到高排。前一半是低价半边，后一半是高价半边。个数是奇数时，高价半边多一个。例如 7 个航次，低价 3 个，高价 4 个。\n\n低价半边、高价半边两列，各写这一半的平均每晚票价，和这一半的平均上座率。这是直接平均，还没有用对数。",
        },
        {
          h: "第 4 步 · 怎样读这两半",
          p: "低价半边的上座率高于高价半边，表示在这一区里，更贵的那一半船订得更空。两边接近，表示切一刀看不出差别。\n\n这还不是[[elasticity]]的斜率。它只回答「贵的一半 vs 便宜的一半」。一个特别贵、特别空的航次会拉动高价半边的平均。",
        },
        {
          h: "第 5 步 · 为什么要取对数",
          p: "斜率不用「元」和「百分比」直接相减，因为 1000 元涨到 2000 元是翻倍，2000 元涨到 3000 元只是涨一半。取自然对数后，翻倍的差距是固定的：ln(2) ≈ 0.693。\n\n上座率先收进 0.01 到 0.999。0 和 1 的对数没有意义，或者会变成无穷。页面用收过之后的数。",
        },
        {
          h: "第 6 步 · 两个点看懂斜率，页面用全部点",
          p: "假设只有两个航次：每晚 1000 元、上座率 0.90；每晚 2000 元、上座率 0.70。ln(1000) ≈ 6.91，ln(2000) ≈ 7.60，相差 0.69。ln(0.90) ≈ −0.105，ln(0.70) ≈ −0.357，相差 −0.252。斜率 ≈ −0.252 / 0.69 ≈ −0.37。\n\n页面不是只用两个点。它用这一区全部航次，找一条直线，让「预测的对数上座率」和「实际的对数上座率」之差的平方加起来最小。这就是[[ols]]。斜率是这条直线的倾斜。两个点的例子只说明倾斜怎么读。",
        },
        {
          h: "第 7 步 · 负数、零、拟合优度",
          p: "斜率小于 0：每晚票价更高的一侧，上座率更低。−0.10 比 −0.26 更平，价格按比例变化时，上座率动得更少。斜率接近 0：这些点里看不出价格和上座率的同向或反向。\n\n拟合优度接近 1：这些点差不多贴着直线。接近 0：直线只解释了一小部分上下波动，高低两半仍可能有差别。它不是「价格造成了上座率」。同一航区里，船、季节、目的地也在变。",
        },
        {
          h: "第 8 步 · 下面那张每晚票价表",
          p: "它列出通过第 1 步的航次里，每晚票价最低的 12 个，从低到高。列是出发日、航区、目的地、每晚票价、上座率。这是明细，不是高低两半。\n\n少于 8 笔预订的航次不会出现在这里，也不会进入斜率。",
        },
      ],
    },
    en: {
      lead: "This folder asks whether, inside one region, sailed departures with a higher nightly fare also have lower occupancy. The folder name is redkite_pricing. It does not print a recommended fare for a future sailing. Cancelled bookings are left out.",
      steps: [
        {
          h: "Step 1 · Turn one sailing into two numbers",
          p: "Keep sailings that departed on or before the [[cutoff]], with at least 8 non-cancelled bookings, nights above zero, and sellable cabins above zero. Nightly fare is the average fare_cny of those bookings divided by nights. Occupancy is the booking count divided by cabin_capacity.\n\nTen bookings averaging 6,000 yuan on a 4-night cruise have a nightly fare of 1,500. 180 bookings and 200 sellable cabins is 90% occupancy. Onboard spend is not part of the fare.",
        },
        {
          h: "Step 2 · Split by region",
          p: "Japan, Korea, Southeast Asia, and Coastal are separate. A region with fewer than 6 sailings that passed step 1 is labelled “fewer than 6 sailings, so no split”. It is not cut into halves and it has no slope.\n\nRegion comes from the sailing table. Blank regions share one blank name.",
        },
        {
          h: "Step 3 · Cut the region in half by nightly fare",
          p: "Sort that region's sailings from the cheapest night to the dearest. The first half is the lower-fare half. The rest is the higher-fare half. With an odd count, the higher half has one extra sailing. Seven sailings means 3 lower and 4 higher.\n\nThe two columns show each half's average nightly fare and each half's average occupancy. Those are plain averages. Logarithms have not been used yet.",
        },
        {
          h: "Step 4 · How to read the two halves",
          p: "If the lower-fare half has higher occupancy, the dearer half of this region sailed emptier. If the two occupancies are close, one cut does not show a difference.\n\nThis is not the [[elasticity]] slope yet. It only compares the dearer half with the cheaper half. One very expensive, very empty sailing pulls the higher half's average.",
        },
        {
          h: "Step 5 · Why the log is used",
          p: "The slope does not subtract yuan from percentages. A move from 1,000 to 2,000 yuan is a doubling. A move from 2,000 to 3,000 is a rise of one half. After the natural log, a doubling is a fixed gap: ln(2) ≈ 0.693.\n\nOccupancy is pulled into the range 0.01 to 0.999 first. The log of 0 or 1 is undefined or infinite. The page uses the pulled-in number.",
        },
        {
          h: "Step 6 · Two points show the slope; the page uses every point",
          p: "Suppose only two sailings: 1,000 yuan a night at occupancy 0.90, and 2,000 yuan at 0.70. ln(1,000) ≈ 6.91 and ln(2,000) ≈ 7.60, a gap of 0.69. ln(0.90) ≈ −0.105 and ln(0.70) ≈ −0.357, a gap of −0.252. The slope is about −0.252 / 0.69 ≈ −0.37.\n\nThe page does not use two points. It uses every sailing in the region and finds the straight line that makes the squared gaps between predicted and actual log occupancy as small as possible. That is [[ols]]. The slope is the tilt of that line. The two-point sum is only a way to read a tilt.",
        },
        {
          h: "Step 7 · A negative number, zero, and the fit",
          p: "A slope below zero means the higher nightly-fare side has lower occupancy. −0.10 is flatter than −0.26: when fare changes by a given proportion, occupancy moves less. A slope near zero means these points do not show fare and occupancy moving together or apart.\n\nA fit near 1 means the points sit close to the line. A fit near 0 means the line accounts for little of the up and down, even if the two halves still differ. It does not mean price caused occupancy. Ship, season, and destination also change inside one region.",
        },
        {
          h: "Step 8 · The nightly-fare table underneath",
          p: "It lists the 12 sailings that passed step 1 with the lowest nightly fare, cheapest first. The columns are departure, region, destination, nightly fare, and occupancy. That is a detail list, not the two halves.\n\nA sailing with fewer than 8 bookings is absent here and absent from the slope.",
        },
      ],
    },
  },
  media_mix_modeling: {
    zh: {
      lead: "这个目录把一周里各个渠道的花费，和同一周的未取消预订笔数放进一条方程。这就是[[mmm]]。一周的花费只对这一周，没有[[adstock]]。取消的预订不计入当周笔数。",
      steps: [
        {
          h: "第 1 步 · 一周从周一开始",
          p: "预订日和媒介表的 week_start 都归到那一周的周一。周日归到前面那个周一。按世界时计算；这两列只有日期、没有钟点，所以一般不影响归周。\n\n同一渠道、同一周若有多行花费，先加总。同一周的未取消预订，按 book_date 归周后计数。",
        },
        {
          h: "第 2 步 · 哪些周进入方程",
          p: "只使用媒介表里出现过的周。这一周媒介有花费、预订是 0，这一周仍进入，预订数记 0。这一周有预订、媒介表没有这一周，这一周不进入。\n\n渠道按总花费从高到低，最多留 8 个。第 9 名及以后不进方程，它们的花费也不会被算到别人头上，只是被整段忽略。周数少于 12，或一个渠道都没有，这个目录不计算。",
        },
        {
          h: "第 3 步 · 花费先换成「万元」",
          p: "进入方程的花费 = 这一周这一渠道的花费元 / 10000。系数因此读成「每多 1 万元，预订笔数对应多多少」。\n\n例如一周搜索花了 200000 元，方程里的搜索是 20。页面表里的周均花费再换回元，所以你看到的仍是金额。",
        },
        {
          h: "第 4 步 · 一条方程同时放进所有渠道",
          p: "当周预订笔数 ≈ 底数 + 搜索系数 × 搜索万元 + 信息流系数 × 信息流万元 + … 每一个留下的渠道各有一项。\n\n[[ols]]要找的是这样一组系数：每一周用这组系数算出来的笔数，和实际笔数之差，平方之后加总，这个总和最小。不是先单独看搜索、再单独看信息流。",
        },
        {
          h: "第 5 步 · 用两个周看懂一条直线",
          p: "假如只有搜索一个渠道。第 1 周 1 万元、10 笔预订；第 2 周 2 万元、14 笔。一条贴合的直线可以是：笔数 ≈ 6 + 4 × 万元。多 1 万元，对应多 4 笔。6 是从这两个点反推的底，不是「不做广告也会有 6 笔」的实验结果。\n\n多个渠道时，同一周每个渠道各有一个花费。系数是「其他渠道的花费也在这条方程里」时的对应数字。两个渠道总在同一周一起加减，方程很难把功劳拆开，系数会互相挤。",
        },
        {
          h: "第 6 步 · 渠道贡献不是金额",
          p: "[[contribution]] = 该渠道系数 × 该渠道的周均花费（万元）。条形图按这个数从大到小排，小于 0 的条按 0 画，表里仍显示负数。\n\n沿用上一步：系数 4，周均 2 万元，贡献 = 8。读成「在这条方程里，这个渠道一周的平均花费对应 8 笔预订」。它不是元，也不是把这个渠道关掉之后会少掉的笔数。关掉一个渠道，其他渠道的系数也会变，页面没有做这个实验。",
        },
        {
          h: "第 7 步 · 拟合优度",
          p: "先算每周实际笔数离「所有周的平均笔数」有多远，平方后加总。再算实际笔数离「方程算出的笔数」有多远，平方后加总。拟合优度 = 1 − 第二份 / 第一份。\n\n接近 1：方程画出的周和实际周很近。接近 0：还不如每周都猜平均值。页面标题下的那一句里有这个数。",
        },
        {
          h: "第 8 步 · 它故意没做的事",
          p: "没有把上一周的花费残留到下一周。一篇周一投放、周五才下单的效果，如果跨周，会算到下单那一周，对不上投放那一周。\n\n没有季节、没有价格、没有航次。预订特别多的一周，如果各渠道花费也高，方程会把笔数对应到花费上，即使那一周只是假期。系数是一起出现时的对应，不是把某一渠道单独加减后的结果。",
        },
      ],
    },
    en: {
      lead: "This folder puts each channel's spend in a week into one equation with that week's count of non-cancelled bookings. That is the [[mmm]]. A week's spend matches only that week. [[adstock]] is not applied. Cancelled bookings are not in the weekly count.",
      steps: [
        {
          h: "Step 1 · A week starts on Monday",
          p: "Both book_date and the media table's week_start are moved to the Monday of that week. A Sunday belongs to the Monday before it. The clock is UTC. These columns are dates without a time, so the Monday rarely changes.\n\nSeveral spend rows for the same channel and week are added first. Non-cancelled bookings are counted after their book date is moved to that Monday.",
        },
        {
          h: "Step 2 · Which weeks enter the equation",
          p: "Only weeks that appear in the media table are used. A media week with zero bookings still enters, with a count of 0. A week that has bookings but no media row stays out.\n\nChannels are kept in order of total spend, at most 8. Channel 9 and the rest are not in the equation. Their spend is not given to someone else; it is ignored. Fewer than 12 weeks, or no channel, and this folder is not calculated.",
        },
        {
          h: "Step 3 · Spend enters as units of 10,000 yuan",
          p: "The number in the equation is that channel's yuan that week divided by 10,000. The coefficient then reads as extra bookings lined up with an extra 10,000 yuan.\n\nSearch spend of 200,000 yuan in a week is 20 inside the equation. The table converts average weekly spend back to yuan, so the amount you see is money again.",
        },
        {
          h: "Step 4 · Every channel sits in the same equation",
          p: "Bookings that week ≈ baseline + search coefficient × search units + feed coefficient × feed units + one term for each channel that was kept.\n\n[[ols]] looks for the coefficients that make the squared gaps between fitted bookings and actual bookings as small as possible, added across weeks. It does not fit search alone and then feed alone.",
        },
        {
          h: "Step 5 · Two weeks, one straight line",
          p: "Suppose search is the only channel. Week 1 is 10,000 yuan and 10 bookings. Week 2 is 20,000 yuan and 14 bookings. A line that follows them can be: bookings ≈ 6 + 4 × units of 10,000 yuan. Another 10,000 yuan lines up with 4 bookings. The 6 is backed out of these two points. It is not an experiment that found 6 bookings with no ads.\n\nWith several channels, each week has a spend for each of them. A coefficient is the association while the other channels are also in the equation. Two channels that rise and fall in the same weeks are hard to separate, and the coefficients crowd each other.",
        },
        {
          h: "Step 6 · Channel contribution is not money",
          p: "[[contribution]] is the channel coefficient times that channel's average weekly spend, in units of 10,000 yuan. The bars sort this number from largest to smallest. A negative contribution is drawn as 0; the table still shows the minus.\n\nUsing the previous step: coefficient 4 and an average week of 2 units gives a contribution of 8. Read it as “inside this equation, an average week of this channel lines up with 8 bookings.” It is not yuan, and it is not how many bookings would disappear if the channel were turned off. Turning a channel off would also change the other coefficients. The page does not run that experiment.",
        },
        {
          h: "Step 7 · The fit",
          p: "First add up the squared distances from each week's actual bookings to the average week. Then add up the squared distances from the actual bookings to the equation's bookings. The fit is 1 minus the second total divided by the first.\n\nNear 1, the equation's weeks sit close to the actual weeks. Near 0, guessing the average every week would have done as well. The sentence under the folder name includes this number.",
        },
        {
          h: "Step 8 · What is left out on purpose",
          p: "Spend from last week is not left behind in this week. An ad on Monday and a booking on Friday of the next week is counted in the booking week, not the ad week.\n\nThere is no season, no price, and no sailing. A week with many bookings and high spend on every channel lines the bookings up with the spend, even if the week was a holiday. A coefficient is an association while the channels sit together, not the result of changing one channel on its own.",
        },
      ],
    },
  },
  sales_forecast: {
    zh: {
      lead: "这个目录按预订日，把未取消订单的票款加到每一周，再用最近的周均票款当作后面 8 周的预测。它不看季节，往后每一周都是同一个数。取消的订单不进入。船上消费不进入，只用 fare_cny。",
      steps: [
        {
          h: "第 1 步 · 一周的实际票款",
          p: "每一笔未取消、并且 book_date 不晚于[[cutoff]]的预订，把 fare_cny 加到它的预订日所在周。一周从周一开始，周日归到前一个周一。\n\n这一周没有这样的订单，这一周就不会出现。后面说的「前 8 周」是往前数 8 个有票款的周，不是日历上连续 8 个星期。",
        },
        {
          h: "第 2 步 · 靠近截止日的周先拿开",
          p: "从截止日往回 21 天，得到一条线。周一落在这条线之后的周，画在「实际」里，用另一种颜色，不参与平均，也不参与误差。示例截止日 2025-10-12 的这条线是 2025-09-21。\n\n这样做是因为离截止日太近的一周，订单可能还没写完。周一在线上或更早的周，叫拟合周。拟合周少于 16 个，这个目录不计算。",
        },
        {
          h: "第 3 步 · 预测用的那个常数",
          p: "取最后 8 个拟合周，把每周票款加总再除以 8。这个平均数就是指标卡上的「近 8 个拟合周的平均票款」。\n\n例如这 8 周分别是 10 万、12 万、…，平均 11 万。后面每一周的预测都写成 11 万，不再一条周一条线。",
        },
        {
          h: "第 4 步 · 误差用更早的周来考这套办法",
          p: "从第 9 个拟合周开始，每一周都假装还没看到它。预测 = 它前面 8 个拟合周的平均票款。这一周的误差 = |实际 − 预测| / 实际。实际票款是 0 的周跳过，避免除以 0。\n\n[[mape]]是这些误差的平均。0.30 表示平均差了实际票款的三成。它考的是「用前 8 周的平均去猜下一周」，不是拿最后那个常数回头去拟合已经用过的周。",
        },
        {
          h: "第 5 步 · 手算一周误差",
          p: "前 8 周平均 100000 元，这一周实际 80000 元。误差 = |80000 − 100000| / 80000 = 0.25，也就是 25%。下一周如果实际 100000、预测仍按它自己的前 8 周重算，不会自动还用 100000。\n\n每一周的前 8 周窗口都会往前滑一格。所以 MAPE 里的预测每周不同。页面公布的那一个未来常数，只用最后 8 个拟合周，算一次。",
        },
        {
          h: "第 6 步 · 往后 8 周怎么排",
          p: "找到有票款的最后一周（可能是那条 21 天线之后、没有进入拟合的周），然后每 7 天一周一周地写出 8 个周一。每一周的金额都是第 3 步的那个常数。\n\n条形图下方「预测」就是这 8 根一样长的条。它不是越往后越高或越低。",
        },
        {
          h: "第 7 步 · 上方「实际」的两种颜色",
          p: "实际只画最近 16 个有票款的周。颜色深的是拟合周。另一种颜色是截止日前 21 天内的周，给你看最近发生了什么，但没有拿去算平均和误差。\n\n如果最近几周明显低于前面，那个常数仍由最后 8 个拟合周决定，不会因为尾部一周很低就改口。尾部被故意留在拟合之外。",
        },
        {
          h: "第 8 步 · 它适合什么、不适合什么",
          p: "它适合看「最近这段时间，一周大概卖出多少票款」。春节、暑期、某个航次集中开卖，都不会单独被认出来。未来 8 周写成同一个数，就是这个限制。\n\n换一份预订 CSV，只要有 book_date 和 fare_cny，周和常数会重算。没有这两列，页面只列出字段名。",
        },
      ],
    },
    en: {
      lead: "This folder adds fare_cny of non-cancelled bookings onto the week of the book date, then uses the recent weekly average as the forecast for the next 8 weeks. There is no season. Every future week is the same number. Cancelled bookings are left out. Onboard spend is left out; only fare_cny is used.",
      steps: [
        {
          h: "Step 1 · A week's actual fare",
          p: "Each non-cancelled booking with book_date on or before the [[cutoff]] adds its fare_cny to the week of that book date. A week starts on Monday. Sunday belongs to the previous Monday.\n\nA week with no such booking does not appear. “The previous 8 weeks” means the previous 8 weeks that have fare, not eight calendar weeks in a row.",
        },
        {
          h: "Step 2 · Weeks close to the cutoff are set aside",
          p: "Go back 21 days from the cutoff. A week whose Monday is after that line is drawn under Actual in the other colour. It is not in the average and not in the error. If the cutoff is 2025-10-12, the line is 2025-09-21.\n\nThe reason is that a week very close to the cutoff may still be incomplete. Weeks whose Monday is on or before the line are the fitted weeks. Fewer than 16 fitted weeks, and this folder is not calculated.",
        },
        {
          h: "Step 3 · The constant used as the forecast",
          p: "Take the last 8 fitted weeks, add their fares, and divide by 8. That average is the card named with the last 8 fitted weeks.\n\nIf those weeks average 110,000, every future week is written as 110,000. There is not a different line for each future week.",
        },
        {
          h: "Step 4 · The error tests the same idea on earlier weeks",
          p: "Starting at the 9th fitted week, pretend that week has not been seen. The prediction is the average fare of the 8 fitted weeks before it. That week's error is |actual − prediction| / actual. A week whose actual fare is 0 is skipped, so the page does not divide by zero.\n\n[[mape]] is the average of those errors. 0.30 means the average gap is 30 percent of the actual fare. It tests “predict the next week with the previous 8-week average.” It does not score the final constant against weeks that were already used to build it.",
        },
        {
          h: "Step 5 · One week's error by hand",
          p: "The previous 8 weeks average 100,000 yuan and this week is actually 80,000. The error is |80,000 − 100,000| / 80,000 = 0.25, which is 25%. The next week recomputes its own previous 8 weeks. It does not keep 100,000 automatically.\n\nThe 8-week window slides forward by one fitted week each time, so the predictions inside MAPE differ by week. The single future constant published on the page is computed once, from the last 8 fitted weeks.",
        },
        {
          h: "Step 6 · How the next 8 weeks are laid out",
          p: "Find the last week that has any fare. That week may sit after the 21-day line and may not be a fitted week. Then write 8 Mondays, 7 days apart. Each amount is the constant from step 3.\n\nThe Forecast bars are those 8 bars, all the same length. The forecast does not rise or fall as it moves forward.",
        },
        {
          h: "Step 7 · The two colours under Actual",
          p: "Actual draws the latest 16 weeks that have fare. The main colour is a fitted week. The other colour is a week inside 21 days of the cutoff. Those weeks show what just happened and are not used for the average or the error.\n\nIf the latest weeks are much lower than the ones before them, the constant is still set by the last 8 fitted weeks. A low tail does not change it. The tail was left out of the fit on purpose.",
        },
        {
          h: "Step 8 · What this is for",
          p: "It answers “about how much fare has a recent week been selling.” A holiday, a summer, or one sailing opening for sale is not picked out on its own. Writing the next 8 weeks as one number is that limit.\n\nAnother booking CSV with book_date and fare_cny recomputes the weeks and the constant. Without those columns, the page lists the field names.",
        },
      ],
    },
  },
  customer_er: {
    zh: {
      lead: "这个目录做[[entity]]：同一个[[household]]算一家。它不比较姓名，也不合并长得像的两行。下面的「待核对」只是把特征相同、家庭编号不同的人列出来。",
      steps: [
        {
          h: "第 1 步 · 一家是怎么合成的",
          p: "客人表里 household_id 相同的行合成一家。没有家庭编号的客人不进入任何一家。家庭数是编号的个数，不是客人的个数。\n\n两人及以上的家庭，是这一家在客人表里至少有两行。其中一个人从没订过船，仍然算一个人。",
        },
        {
          h: "第 2 步 · 这一家的消费",
          p: "消费 = 每个成员未取消预订的 fare_cny + onboard_cny，再加总。取消的不进入。没有预订的成员贡献 0。\n\n这和流失、分群里的个人消费是同一笔账，只是按家庭编号加在一起。",
        },
        {
          h: "第 3 步 · 同行航次",
          p: "看未取消预订。某一个 sailing_id 上，这一家至少有两名成员各有一笔预订，这个航次算一次同行。\n\n两个人订了同一航次，同行 +1。两个人订了不同航次，同行不加。表里最多展示 8 家，先按人数从多到少，人数相同再按消费从高到低。客人编号最多写 4 个，这一家还有更多人时，后面的不写在格子里。",
        },
        {
          h: "第 4 步 · 待核对不是合并",
          p: "另起一组条件：居住地、年龄段、[[loyalty]]、首航年份都有值，而且四项完全相同，但是家庭编号不同。这样的人放进同一组，供人眼看。页面不改他们的编号，也不把消费加到一起。\n\n四项里缺任何一项的客人，不参加待核对。例如没有年龄段，就不会因为居住地和等级相同被列出来。",
        },
        {
          h: "第 5 步 · 待核对的组按什么顺序出现",
          p: "指标卡上的组数，是全部这样的组。表里最多 8 组，按客人在文件里第一次出现的顺序，不是按组里人数从多到少。每一组最多写 4 个客人编号。\n\n所以表不是「最可疑的 8 组」。它是先被扫到的 8 组。组数大于 8 时，后面的组只计入指标卡。",
        },
        {
          h: "第 6 步 · 手算两家和一组待核对",
          p: "客人 A、B 的家庭编号都是 H00001，合成一家，人数 2。两人都订了航次 S1，同行航次是 1。客人 C 的编号是 H00009，单独一家。\n\n如果 A 和 C 的居住地、年龄段、等级、首航年都是「华东、30–39、金卡、2024」，而家庭编号不同，他们成为一组待核对。A 仍留在 H00001，C 仍留在 H00009。",
        },
        {
          h: "第 7 步 · 和理想关系图里的家庭表",
          p: "五张示例表没有单独的家庭表。当前关系图不会画出家庭，只会在客人表上看到 household_id。理想图里家庭是一张自己的表。\n\n这个目录用编号把人归到一起，用来补「现在还没有家庭表」时的查看，不是去生成那张理想表。",
        },
        {
          h: "第 8 步 · 它不做什么",
          p: "不看名字、电话、地址的相似程度。两个家庭编号不同的人，即使四项特征相同，也保持两家。要合并，需要改客人表里的编号后再导入。\n\n没有 household_id 这一列时，目录不计算，页面列出 guest.household_id。",
        },
      ],
    },
    en: {
      lead: "This folder is the [[entity]] step: one [[household]] id is one household. It does not compare names, and it does not merge two rows that look alike. The review list only shows people who share traits and do not share a household id.",
      steps: [
        {
          h: "Step 1 · How one household is assembled",
          p: "Rows on the guest table with the same household_id become one household. A guest with no household id is not in any household. The household count is the number of ids, not the number of guests.\n\nA household of two or more has at least two rows on the guest table. A person who never booked still counts as a person.",
        },
        {
          h: "Step 2 · The household's spend",
          p: "Spend adds fare_cny plus onboard_cny on every member's non-cancelled bookings. Cancelled bookings are left out. A member with no booking adds 0.\n\nThis is the same money as in churn and segments, summed under the household id.",
        },
        {
          h: "Step 3 · Shared sailings",
          p: "Look at non-cancelled bookings. If at least two members each have a booking on the same sailing_id, that sailing counts as one shared sailing.\n\nTwo people on sailing S1 add one. Two people on different sailings add none. The table shows at most 8 households, largest membership first, and higher spend when the membership ties. At most 4 guest ids are written. Further members of that household stay out of the cell.",
        },
        {
          h: "Step 4 · The review list is not a merge",
          p: "A separate rule: home region, age band, [[loyalty]] tier, and first-cruise year are all filled in, all four match, and the household ids differ. Those guests are listed for a person to look at. The page does not change their ids and does not add their spend together.\n\nA guest missing any of the four fields is not in the review list. Without an age band, matching region and tier is not enough to be listed.",
        },
        {
          h: "Step 5 · The order of the review groups",
          p: "The card count is every such group. The table shows at most 8, in the order the first guest of that group appeared in the file, not from the largest group to the smallest. Each group writes at most 4 guest ids.\n\nThe table is not “the 8 groups most worth reviewing.” It is the 8 groups encountered first. Groups after the eighth are only in the card count.",
        },
        {
          h: "Step 6 · Two households and one review group, by hand",
          p: "Guests A and B both have household id H00001, so they are one household of 2 people. If both booked sailing S1, shared sailings is 1. Guest C has id H00009 and is a household alone.\n\nIf A and C both have East China, age 30–39, gold, and first cruise 2024, but different household ids, they become one review group. A stays in H00001. C stays in H00009.",
        },
        {
          h: "Step 7 · The household table on the target diagram",
          p: "The five example tables have no household table. The current diagram does not draw one. It only shows household_id on the guest table. The target diagram keeps household as its own table.\n\nThis folder groups people by the id so there is something to read while that table is absent. It does not create the target table.",
        },
        {
          h: "Step 8 · What it does not do",
          p: "It does not look at similar names, phones, or addresses. Two people with different household ids stay two households even when all four traits match. Merging them means editing the ids in the guest file and importing again.\n\nWithout a household_id column, the folder is not calculated and the page names guest.household_id.",
        },
      ],
    },
  },
};
