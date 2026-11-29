"""Builds data/seeds.json (crop needs for about 115 Indian crops) and data/cache/district-centroids.json.

Crop needs come from FAO ECOCROP (2,568 species; temperature, rainfall, soil and crop-cycle ranges), taken from the
copy of the full database published by the OpenCLIM project:
    curl -sSL -o ecocrop.csv https://raw.githubusercontent.com/OpenCLIM/ecocrop/main/EcoCrop_DB.csv
    python server/scripts/build-seeds.py ecocrop.csv
ECOCROP is species-level and global: it says what climate a crop grows in, not a variety's seed rate or spacing.
The local names below are ours (Hindi, Gujarati and how farmers type them in Roman letters).
"""
import csv
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SERVER = os.path.dirname(HERE)
ROOT = os.path.dirname(SERVER)

# key: (ECOCROP scientific name, English, Hindi in Roman letters, Gujarati, Roman aliases, Devanagari + Gujarati names)
# Short or ambiguous words are left out on purpose: "aam" (common), "jai" (victory), "moth" (the insect),
# "chai" (the drink), "dates" (calendar), "kaafi" (enough), "tal" (postpone), "khus" (khush), "bor" (borewell).
CROPS = {
    # cereals and millets
    'rice': ('Oryza sativa', 'rice', 'dhaan', 'ડાંગર', 'dhaan|paddy|rice|chawal|chaval|dangar|daangar|chokha', ['धान', 'चावल', 'ડાંગર', 'ચોખા']),
    'wheat': ('Triticum aestivum', 'wheat', 'gehun', 'ઘઉં', 'gehun|gehu|gehoon|genhu|ghau|ghaun|wheat', ['गेहूं', 'गेहूँ', 'ઘઉં']),
    'maize': ('Zea mays', 'maize', 'makka', 'મકાઈ', 'makka|makai|makki|maize|corn|bhutta', ['मक्का', 'मकई', 'મકાઈ']),
    'bajra': ('Pennisetum glaucum', 'pearl millet', 'bajra', 'બાજરી', 'bajra|bajri|bajro|pearl millet', ['बाजरा', 'બાજરી', 'બાજરો']),
    'jowar': ('Sorghum bicolor', 'sorghum', 'jowar', 'જુવાર', 'jowar|juvar|jwar|jowari|jondhla|sorghum', ['ज्वार', 'જુવાર']),
    'ragi': ('Eleusine coracana ssp. coracana', 'finger millet', 'ragi', 'નાગલી', 'ragi|nachni|nachani|mandua|madua|finger millet|nagli', ['रागी', 'मंडुआ', 'नाचनी', 'નાગલી', 'રાગી']),
    'barley': ('Hordeum vulgare', 'barley', 'jau', 'જવ', 'barley|jau ki|jau ka|jau ke|jau bo\\w*', ['जौ', 'જવ']),
    'kangni': ('Setaria italica', 'foxtail millet', 'kangni', 'કાંગ', 'kangni|kakun|foxtail millet|foxtail', ['कंगनी', 'કાંગ']),
    'kodo': ('Paspalum scrobiculatum', 'kodo millet', 'kodo', 'કોદરા', 'kodo|kodra|kodri|kodo millet', ['कोदो', 'કોદરા']),
    'kutki': ('Panicum sumatrense', 'little millet', 'kutki', 'કુટકી', 'kutki|little millet|samai', ['कुटकी']),
    'cheena': ('Panicum miliaceum', 'proso millet', 'cheena', 'ચીના', 'cheena|proso millet|proso', ['चीना']),
    'sanwa': ('Echinochloa frumentacea', 'barnyard millet', 'sanwa', 'મોરૈયો', 'sanwa|sawa|jhangora|barnyard millet|moraiyo|moraiya', ['सांवा', 'झंगोरा', 'મોરૈયો']),
    'oats': ('Avena sativa', 'oats', 'jai (oats)', 'ઓટ', 'oats|oat', ['ओट्स']),
    'buckwheat': ('Fagopyrum esculentum', 'buckwheat', 'kuttu', 'કુટ્ટુ', 'kuttu|buckwheat|ogal', ['कुट्टू']),
    'rajgira': ('Amaranthus hypochondriacus', 'grain amaranth', 'rajgira', 'રાજગરો', 'rajgira|ramdana|grain amaranth|rajgaro', ['राजगिरा', 'रामदाना', 'રાજગરો']),
    'quinoa': ('Chenopodium quinoa', 'quinoa', 'quinoa', 'કિનોઆ', 'quinoa|kinwa', ['क्विनोआ']),
    # pulses
    'chana': ('Cicer arietinum', 'chickpea', 'chana', 'ચણા', 'chana|channa|chanaa|chickpea|harbhara|kabuli chana', ['चना', 'ચણા']),
    'tur': ('Cajanus cajan', 'pigeon pea', 'arhar', 'તુવેર', 'arhar|tur|toor|tuar|tuver|tuvar|pigeon pea|redgram|red gram', ['अरहर', 'तुअर', 'तूर', 'તુવેર']),
    'moong': ('Vigna radiata', 'green gram', 'moong', 'મગ', 'moong|mung|mag|green gram|greengram', ['मूंग', 'मूँग', 'મગ']),
    'urad': ('Vigna mungo', 'black gram', 'urad', 'અડદ', 'urad|udad|urd|black gram|blackgram', ['उड़द', 'उड़द', 'उरद', 'અડદ']),
    'masoor': ('Lens culinaris', 'lentil', 'masoor', 'મસૂર', 'masoor|masur|lentil|lentils', ['मसूर', 'મસૂર']),
    'matar': ('Pisum sativum', 'pea', 'matar', 'વટાણા', 'matar|mattar|peas|pea|vatana|vatana', ['मटर', 'વટાણા']),
    'moth': ('Vigna aconitifolia', 'moth bean', 'moth', 'મઠ', 'matki|moth bean|moth dal|mothbean', ['मोठ', 'મઠ']),
    'lobia': ('Vigna unguiculata', 'cowpea', 'lobia', 'ચોળી', 'lobia|lobiya|chawli|chavli|cowpea|chola|choli', ['लोबिया', 'ચોળા', 'ચોળી']),
    'kulthi': ('Macrotyloma uniflorum', 'horse gram', 'kulthi', 'કળથી', 'kulthi|kulith|kuleeth|horse gram|horsegram', ['कुलथी', 'કળથી']),
    'rajma': ('Phaseolus vulgaris', 'kidney / French bean', 'rajma', 'ફણસી', 'rajma|rajmah|kidney bean|french bean|frenchbean|fansi|fanasi', ['राजमा', 'રાજમા', 'ફણસી']),
    'khesari': ('Lathyrus sativus', 'grass pea', 'khesari', 'ખેસારી', 'khesari|lathyrus|teora|grass pea', ['खेसारी']),
    'guar': ('Cyamopsis tetragonoloba', 'cluster bean', 'guar', 'ગુવાર', 'guar|gawar|gavar|cluster bean|clusterbean', ['ग्वार', 'ગુવાર']),
    'sem': ('Lablab purpureus', 'hyacinth bean', 'sem', 'વાલ', 'sem ki|sem ke|sem ka|valor|val papdi|papdi|lablab', ['सेम', 'વાલ', 'પાપડી']),
    'ricebean': ('Vigna umbellata', 'rice bean', 'rice bean', 'રાઇસ બીન', 'rice bean|ricebean|naurangi', []),
    # oilseeds
    'groundnut': ('Arachis hypogaea', 'groundnut', 'moongfali', 'મગફળી', 'moongfali|mungfali|moongphali|mungphali|magfali|magphali|singdana|groundnut|groundnuts|peanut|peanuts', ['मूंगफली', 'मूँगफली', 'મગફળી']),
    'soybean': ('Glycine max', 'soybean', 'soyabean', 'સોયાબીન', 'soyabean|soybean|soya|soy', ['सोयाबीन', 'સોયાબીન']),
    'mustard': ('Brassica juncea', 'mustard', 'sarson', 'રાયડો', 'sarson|sarso|mustard|raida|rayda|rai ki kheti', ['सरसों', 'राई', 'રાયડો', 'રાયડા']),
    'toria': ('Brassica campestris', 'rapeseed (toria)', 'toria', 'તોરિયા', 'toria|lahi|rapeseed|canola', ['तोरिया', 'लाही']),
    'til': ('Sesamum indicum', 'sesame', 'til', 'તલ', 'til|sesame|gingelly', ['तिल', 'તલ']),
    'sunflower': ('Helianthus annuus', 'sunflower', 'surajmukhi', 'સૂર્યમુખી', 'surajmukhi|suryamukhi|sunflower', ['सूरजमुखी', 'સૂર્યમુખી']),
    'castor': ('Ricinus communis', 'castor', 'arandi', 'દિવેલા', 'arandi|arand|erandi|eranda|divela|diveli|castor', ['अरंडी', 'अरण्डी', 'એરંડા', 'દિવેલા', 'દિવેલી']),
    'alsi': ('Linum usitatissimum', 'linseed', 'alsi', 'અળસી', 'alsi|alasi|tisi|linseed|flax|flaxseed', ['अलसी', 'અળસી']),
    'safflower': ('Carthamus tinctorius', 'safflower', 'kusum (safflower)', 'કસુંબી', 'safflower|kardi', ['કસુંબી']),
    'ramtil': ('Guizotia abyssinica', 'niger seed', 'ramtil', 'રામતલ', 'ramtil|jagni|niger seed|nigerseed', ['रामतिल']),
    # fibre and cash crops
    'cotton': ('Gossypium hirsutum', 'cotton', 'kapas', 'કપાસ', 'kapas|kapaas|cotton|narma', ['कपास', 'કપાસ']),
    'jute': ('Corchorus capsularis', 'jute', 'patsan', 'શણ', 'jute|patsan|pat san', ['जूट', 'पटसन']),
    'sugarcane': ('Saccharum officinarum', 'sugarcane', 'ganna', 'શેરડી', 'ganna|ganne|sugarcane|ikh|sherdi|serdi', ['गन्ना', 'ईख', 'શેરડી']),
    'tobacco': ('Nicotiana tabacum', 'tobacco', 'tambaku', 'તમાકુ', 'tambaku|tambakoo|tamaku|tobacco', ['तंबाकू', 'तम्बाकू', 'તમાકુ']),
    'mesta': ('Hibiscus cannabinus', 'mesta (kenaf)', 'mesta', 'મેસ્ટા', 'mesta|kenaf|ambadi|patwa', ['मेस्टा']),
    'sunhemp': ('Crotalaria juncea', 'sunn hemp', 'sanai', 'શણ', 'sanai|sunhemp|sunn hemp', ['सनई']),
    'dhaincha': ('Sesbania bispinosa', 'dhaincha', 'dhaincha', 'ઢેંચા', 'dhaincha|dhencha|dhaicha|sesbania', ['ढैंचा']),
    # spices
    'jeera': ('Cuminum cyminum', 'cumin', 'jeera', 'જીરું', 'jeera|jira|jiru|jeeru|cumin', ['जीरा', 'જીરું', 'જીરુ']),
    'dhaniya': ('Coriandrum sativum', 'coriander', 'dhaniya', 'ધાણા', 'dhaniya|dhania|dhana|coriander|kothmir|kothimbir', ['धनिया', 'ધાણા', 'કોથમીર']),
    'saunf': ('Foeniculum vulgare', 'fennel', 'saunf', 'વરિયાળી', 'saunf|sonf|variyali|variali|fennel', ['सौंफ', 'વરિયાળી']),
    'methi': ('Trigonella foenum-graecum', 'fenugreek', 'methi', 'મેથી', 'methi|fenugreek', ['मेथी', 'મેથી']),
    'ajwain': ('Trachyspermum ammi', 'ajwain', 'ajwain', 'અજમો', 'ajwain|ajwan|ajmo|ajma|carom', ['अजवाइन', 'अजवायन', 'અજમો']),
    'suva': ('Anethum graveolens', 'dill', 'suva', 'સુવા', 'suva|dill|shepu', ['सोआ', 'સુવા']),
    'chilli': ('Capsicum annuum', 'chilli / capsicum', 'mirch', 'મરચાં', 'mirch|mirchi|chilli|chili|chillies|marcha|marchu|capsicum|shimla mirch', ['मिर्च', 'मिर्ची', 'મરચાં', 'મરચા', 'મરચી', 'મરચું']),
    'pepper': ('Piper nigrum', 'black pepper', 'kali mirch', 'મરી', 'kali mirch|kaali mirch|black pepper', ['काली मिर्च', 'મરી']),
    'haldi': ('Curcuma longa', 'turmeric', 'haldi', 'હળદર', 'haldi|turmeric|halad|hardar', ['हल्दी', 'હળદર']),
    'adrak': ('Zingiber officinale', 'ginger', 'adrak', 'આદુ', 'adrak|adarak|ginger|aadu|sonth', ['अदरक', 'આદુ']),
    'lahsun': ('Allium sativum', 'garlic', 'lahsun', 'લસણ', 'lahsun|lehsun|lasun|lasan|garlic', ['लहसुन', 'લસણ']),
    'elaichi': ('Elettaria cardamomum', 'cardamom', 'elaichi', 'એલચી', 'elaichi|ilaichi|elchi|cardamom', ['इलायची', 'એલચી']),
    # vegetables
    'aloo': ('Solanum tuberosum', 'potato', 'aloo', 'બટાકા', 'aloo|alu|potato|potatoes|batata|bateta', ['आलू', 'બટાકા', 'બટાટા']),
    'pyaz': ('Allium cepa', 'onion', 'pyaz', 'ડુંગળી', 'pyaz|pyaaz|piyaz|kanda|onion|onions|dungli|dungri', ['प्याज', 'प्याज़', 'ડુંગળી']),
    'tamatar': ('Lycopersicon esculentum', 'tomato', 'tamatar', 'ટામેટા', 'tamatar|tamater|tomato|tomatoes|tameta', ['टमाटर', 'ટામેટા', 'ટમેટા', 'ટામેટાં']),
    'baingan': ('Solanum melongena', 'brinjal', 'baingan', 'રીંગણ', 'baingan|bengan|baigan|brinjal|eggplant|ringan|ringna|vangi', ['बैंगन', 'રીંગણ', 'રીંગણાં', 'રીંગણા']),
    'bhindi': ('Abelmoschus esculentus', 'okra', 'bhindi', 'ભીંડા', 'bhindi|bhinda|okra|ladyfinger|lady finger', ['भिंडी', 'ભીંડા', 'ભીંડો']),
    'pattagobhi': ('Brassica oleracea var. capitata', 'cabbage', 'patta gobhi', 'કોબીજ', 'patta gobhi|pattagobhi|band gobhi|bandh gobhi|cabbage|kobi|kobij', ['पत्ता गोभी', 'पत्तागोभी', 'बंद गोभी', 'કોબી', 'કોબીજ']),
    'phoolgobhi': ('Brassica oleracea var. botrytis', 'cauliflower', 'phool gobhi', 'ફ્લાવર', 'phool gobhi|phoolgobhi|phulgobhi|phul gobhi|gobhi|gobi|cauliflower', ['फूलगोभी', 'फूल गोभी', 'गोभी', 'ફ્લાવર', 'ફુલાવર']),
    'ganthgobhi': ('Brassica oleracea var. gongyloides', 'knol-khol', 'ganth gobhi', 'નોલકોલ', 'ganth gobhi|gaanth gobhi|kohlrabi|knol khol|knolkhol', ['गांठ गोभी']),
    'broccoli': ('Brassica oleracea var. italica', 'broccoli', 'broccoli', 'બ્રોકોલી', 'broccoli|brocoli', ['ब्रोकली', 'બ્રોકોલી']),
    'gajar': ('Daucus carota', 'carrot', 'gajar', 'ગાજર', 'gajar|gajjar|carrot|carrots', ['गाजर', 'ગાજર']),
    'mooli': ('Raphanus sativus', 'radish', 'mooli', 'મૂળા', 'mooli|muli|radish|mula', ['मूली', 'મૂળા', 'મૂળો']),
    'shalgam': ('Brassica rapa var. rapifera', 'turnip', 'shalgam', 'સલગમ', 'shalgam|shaljam|turnip', ['शलगम']),
    'chukandar': ('Beta vulgaris', 'beetroot', 'chukandar', 'બીટ', 'chukandar|chukander|beetroot|beet', ['चुकंदर', 'બીટ']),
    'palak': ('Spinacia oleracea', 'spinach', 'palak', 'પાલક', 'palak|palakh|spinach', ['पालक', 'પાલક']),
    'chaulai': ('Amaranthus tricolor', 'amaranth (leafy)', 'chaulai', 'તાંદળજો', 'chaulai|amaranth|marsa|tandalja|tandaljo', ['चौलाई', 'તાંદળજો']),
    'lettuce': ('Lactuca sativa var. capitata', 'lettuce', 'lettuce', 'લેટ્યુસ', 'lettuce|salad patta', []),
    'lauki': ('Lagenaria siceraria', 'bottle gourd', 'lauki', 'દૂધી', 'lauki|loki|ghiya|dudhi|doodhi|bottle gourd', ['लौकी', 'घीया', 'દૂધી']),
    'karela': ('Momordica charantia', 'bitter gourd', 'karela', 'કારેલા', 'karela|karele|karla|bitter gourd', ['करेला', 'કારેલા', 'કારેલાં']),
    'kheera': ('Cucumis sativus', 'cucumber', 'kheera', 'કાકડી', 'kheera|khira|cucumber|kakdi|kakadi', ['खीरा', 'ककड़ी', 'કાકડી']),
    'kaddu': ('Cucurbita moschata', 'pumpkin', 'kaddu', 'કોળું', 'kaddu|kaddoo|pumpkin|kohla|kolu', ['कद्दू', 'કોળું', 'કોળુ']),
    'kharbooja': ('Cucumis melo', 'muskmelon', 'kharbooja', 'શક્કરટેટી', 'kharbooja|kharbuja|kharbuza|muskmelon|sakkarteti|teti', ['खरबूजा', 'શક્કરટેટી', 'ટેટી']),
    'turai': ('Luffa acutangula', 'ridge gourd', 'turai', 'તુરિયા', 'turai|torai|ridge gourd|turiya|turia', ['तुरई', 'तोरई', 'તુરિયા']),
    'gilki': ('Luffa cylindrica', 'sponge gourd', 'gilki', 'ગલકા', 'gilki|nenua|sponge gourd|galka', ['गिल्की', 'नेनुआ', 'ગલકા']),
    'chichinda': ('Trichosanthes cucumerina', 'snake gourd', 'chichinda', 'પંડોળા', 'chichinda|chachinda|snake gourd|pandola', ['चिचिंडा', 'પંડોળા']),
    'petha': ('Benincasa hispida', 'ash gourd', 'petha', 'પેઠા', 'petha|ash gourd|kumhda', ['पेठा']),
    'shakarkand': ('Ipomoea batatas', 'sweet potato', 'shakarkand', 'શક્કરિયાં', 'shakarkand|shakarkandi|sakarkand|sweet potato|ratalu', ['शकरकंद', 'શક્કરિયાં', 'શક્કરિયા']),
    'arbi': ('Colocasia esculenta', 'taro', 'arbi', 'અળવી', 'arbi|arvi|arabi|alvi|colocasia|taro', ['अरबी', 'અળવી']),
    'suran': ('Amorphophallus paeoniifolius', 'elephant foot yam', 'suran', 'સૂરણ', 'suran|jimikand|zimikand|elephant foot yam', ['सूरन', 'जिमीकंद', 'સૂરણ']),
    'tapioca': ('Manihot esculenta', 'cassava', 'tapioca', 'ટેપીઓકા', 'tapioca|cassava|kappa|simla aloo', ['कसावा']),
    # fruits and plantation crops (perennial: planted once, for years)
    'kela': ('Musa acuminata', 'banana', 'kela', 'કેળ', 'kela|kele|banana|keda', ['केला', 'કેળ', 'કેળા']),
    'mango': ('Mangifera indica', 'mango', 'aam', 'આંબો', 'mango|keri|kairi|aam ke ped|aam ka ped|aam ka bagicha|aam ka bag|aam ki kheti|aam ke paudhe|aam ka paudha', ['आम के पेड़', 'आम का पेड़', 'आम का बाग', 'आम की खेती', 'आम के पौधे', 'કેરી', 'આંબો', 'આંબા']),
    'papita': ('Carica papaya', 'papaya', 'papita', 'પપૈયા', 'papita|papeeta|papaya|papayu', ['पपीता', 'પપૈયા', 'પપૈયું']),
    'amrud': ('Psidium guajava', 'guava', 'amrud', 'જામફળ', 'amrud|amrood|guava|jamfal|jamphal', ['अमरूद', 'જામફળ']),
    'anar': ('Punica granatum', 'pomegranate', 'anar', 'દાડમ', 'anar|anaar|pomegranate|dadam', ['अनार', 'દાડમ']),
    'nimbu': ('Citrus limon', 'lemon', 'nimbu', 'લીંબુ', 'nimbu|neembu|limbu|lemon|kagzi', ['नींबू', 'निम्बू', 'લીંબુ']),
    'santra': ('Citrus reticulata', 'mandarin orange', 'santra', 'સંતરા', 'santra|santara|orange|narangi|kinnow', ['संतरा', 'સંતરા']),
    'angoor': ('Vitis vinifera', 'grapes', 'angoor', 'દ્રાક્ષ', 'angoor|angur|grapes|grape|draksh', ['अंगूर', 'દ્રાક્ષ']),
    'nariyal': ('Cocos nucifera', 'coconut', 'nariyal', 'નાળિયેર', 'nariyal|naariyal|coconut|naliyer|nariyel', ['नारियल', 'નાળિયેર']),
    'chikoo': ('Manilkara zapota', 'sapota', 'chikoo', 'ચીકુ', 'chikoo|chiku|chikku|sapota', ['चीकू', 'ચીકુ']),
    'ber': ('Ziziphus mauritiana', 'ber (Indian jujube)', 'ber', 'બોરડી', 'jujube|bordi|ber ka ped|ber ke ped|ber ki kheti', ['बेर', 'બોરડી']),
    'amla': ('Emblica officinalis', 'Indian gooseberry', 'amla', 'આમળા', 'amla|aonla|awla|gooseberry|amdla', ['आंवला', 'आँवला', 'આમળા']),
    'sitaphal': ('Annona squamosa', 'custard apple', 'sitaphal', 'સીતાફળ', 'sitaphal|seetaphal|sharifa|custard apple', ['सीताफल', 'शरीफा', 'સીતાફળ']),
    'khajoor': ('Phoenix dactylifera', 'date palm', 'khajoor', 'ખજૂર', 'khajoor|khajur|date palm|kharek', ['खजूर', 'ખજૂર', 'ખારેક']),
    'kaju': ('Anacardium occidentale', 'cashew', 'kaju', 'કાજુ', 'kaju|cashew', ['काजू', 'કાજુ']),
    'kathal': ('Artocarpus heterophyllus', 'jackfruit', 'kathal', 'ફણસ', 'kathal|jackfruit|fanas|phanas', ['कटहल', 'ફણસ']),
    'ananas': ('Ananas comosus', 'pineapple', 'ananas', 'અનાનસ', 'ananas|pineapple', ['अनानास', 'અનાનસ']),
    'imli': ('Tamarindus indica', 'tamarind', 'imli', 'આમલી', 'imli|tamarind|aambli', ['इमली', 'આમલી']),
    'sahjan': ('Moringa oleifera', 'drumstick (moringa)', 'sahjan', 'સરગવો', 'sahjan|sahijan|moringa|drumstick|saragva|saragvo|shevga', ['सहजन', 'सहिजन', 'સરગવો', 'સરગવા']),
    'tea': ('Camellia sinensis', 'tea', 'chai (bagan)', 'ચા', 'tea garden|tea plantation|tea bush|chai bagan|chai ki kheti|chai ke paudhe|chai ka bagan', ['चाय बागान', 'चाय की खेती', 'चाय के पौधे']),
    'coffee': ('Coffea arabica', 'coffee', 'coffee', 'કોફી', 'coffee', ['कॉफी', 'कॉफ़ी', 'કોફી']),
    'rubber': ('Hevea brasiliensis', 'rubber', 'rubber', 'રબર', 'rubber', ['रबर']),
    'supari': ('Areca catechu', 'arecanut', 'supari', 'સોપારી', 'supari|areca|arecanut|areca nut', ['सुपारी', 'સોપારી']),
    # herbs, medicinal and aromatic
    'pudina': ('Mentha arvensis var. piperascens', 'mint', 'pudina', 'ફુદીનો', 'pudina|podina|phudina|mint|mentha', ['पुदीना', 'ફુદીનો']),
    'aloevera': ('Aloe barbadensis', 'aloe vera', 'aloe vera', 'કુંવારપાઠું', 'aloe vera|aloevera|aloe|ghritkumari|gwarpatha|gwar patha', ['एलोवेरा', 'ग्वारपाठा', 'કુંવારપાઠું']),
    'ashwagandha': ('Withania somnifera', 'ashwagandha', 'ashwagandha', 'અશ્વગંધા', 'ashwagandha|asgandh', ['अश्वगंधा', 'અશ્વગંધા']),
    'stevia': ('Stevia rebaudiana', 'stevia', 'stevia', 'સ્ટીવિયા', 'stevia', ['स्टीविया']),
    'lemongrass': ('Cymbopogon flexuosus', 'lemongrass', 'lemongrass', 'લેમનગ્રાસ', 'lemongrass|lemon grass|nimbu ghas', ['लेमनग्रास']),
    'vetiver': ('Vetiveria zizanioides', 'vetiver', 'khus', 'વાળો', 'vetiver|khus ghas|khas ghas', []),
    # fodder
    'rijka': ('Medicago sativa', 'lucerne (alfalfa)', 'rijka', 'રજકો', 'rijka|rajka|lucerne|alfalfa', ['रिजका', 'लूसर्न', 'રજકો', 'રજકા']),
    'berseem': ('Trifolium alexandrinum', 'berseem', 'berseem', 'બરસીમ', 'berseem|barseem|egyptian clover', ['बरसीम', 'બરસીમ']),
    'napier': ('Pennisetum purpureum', 'napier grass', 'napier', 'નેપિયર', 'napier|hathi ghas|elephant grass', ['नेपियर', 'हाथी घास', 'નેપિયર']),
    'taramira': ('Eruca sativa', 'taramira (rocket)', 'taramira', 'તારામીરા', 'taramira|tara mira|rocket salad', ['तारामीरा']),
}

# Planted once and kept for years: the planting month can't be read from a one-season model.
PERENNIAL = {'kela', 'mango', 'papita', 'amrud', 'anar', 'nimbu', 'santra', 'angoor', 'nariyal', 'chikoo', 'ber', 'amla', 'sitaphal',
             'khajoor', 'kaju', 'kathal', 'ananas', 'imli', 'sahjan', 'tea', 'coffee', 'rubber', 'supari', 'elaichi', 'pepper',
             'lemongrass', 'vetiver', 'napier', 'rijka', 'aloevera'}

TEXTURE = {'heavy': 'heavy', 'medium': 'medium', 'light': 'light', 'organic': 'organic', 'wide': 'wide'}


def num(v):
    try:
        return float(v) if v not in ('', 'NA') else None
    except ValueError:
        return None


def words(v):
    return [w.strip() for w in (v or '').split(',') if w.strip() and w.strip() != 'NA']


def main(path):
    rows = {r['ScientificName'].strip(): r for r in csv.DictReader(open(path, encoding='latin-1'))}
    out = {}
    for key, (sci, en, hi, gu, roman, native) in CROPS.items():
        r = rows.get(sci)
        if r is None:
            raise SystemExit(f'{sci} not in ECOCROP')
        g = [num(r['GMIN']), num(r['GMAX'])]
        perennial = key in PERENNIAL
        crop = {
            'names': {'en': en, 'hi': hi, 'gu': gu},
            'scientific': sci,
            'roman': roman,
            'native': native,
            'lifespan': 'perennial' if perennial else 'annual',
            'category': r['CAT'].strip(),
            'tempOptC': [num(r['TOPMN']), num(r['TOPMX'])],
            'tempAbsC': [num(r['TMIN']), num(r['TMAX'])],
            'killTempC': num(r['KTMP']),
            'rainOptMm': [num(r['ROPMN']), num(r['ROPMX'])],
            'rainAbsMm': [num(r['RMIN']), num(r['RMAX'])],
            'phOpt': [num(r['PHOPMN']), num(r['PHOPMX'])],
            'soilTexture': [TEXTURE.get(w, w) for w in words(r['TEXT'])],
            'soilDrainage': (r['DRA'] or '').strip() if r['DRA'] not in ('', 'NA') else None,
            'salinity': (r['SAL'] or '').strip() or None,
            'cycleDays': g if g[0] and g[1] else None,
        }
        if None in crop['tempOptC'] + crop['tempAbsC']:
            raise SystemExit(f'{sci}: no temperature range')
        out[key] = crop
    doc = {
        '_note': 'Crop needs from FAO ECOCROP (species-level, global). They describe the climate a crop grows in, '
                 'not a variety\'s seed rate, spacing or water use. Local names are MEGHNAAD\'s.',
        'source': 'FAO ECOCROP database (2,568 species), via OpenCLIM: https://github.com/OpenCLIM/ecocrop',
        'sourceUrl': 'https://www.fao.org/land-water/resources/tools/databases/ecocrop/en',
        'model': 'EcoCrop suitability (Hijmans et al. 2001, as in R dismo::ecocrop) on IMD district normals 1991-2020',
        'crops': out,
    }
    dst = os.path.join(SERVER, 'data', 'seeds.json')
    with open(dst, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
    print(f'{len(out)} crops -> {dst}')

    # District centroids (mean of the outer ring's vertices), so any lat/lon finds its district's climate normals.
    geo = json.load(open(os.path.join(ROOT, 'web', 'public', 'india-districts.json'), encoding='utf-8'))
    cents = {}
    for feat in geo['features']:
        geom = feat['geometry']
        rings = [geom['coordinates'][0]] if geom['type'] == 'Polygon' else [p[0] for p in geom['coordinates']]
        ring = max(rings, key=len)
        cents[feat['properties']['district']] = [round(sum(p[1] for p in ring) / len(ring), 3), round(sum(p[0] for p in ring) / len(ring), 3)]
    dst2 = os.path.join(SERVER, 'data', 'cache', 'district-centroids.json')
    with open(dst2, 'w', encoding='utf-8', newline='\n') as f:
        json.dump({'source': geo.get('source'), 'note': '[lat, lon] mean of outer-ring vertices', 'districts': cents}, f, ensure_ascii=False)
    print(f'{len(cents)} district centroids -> {dst2}')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'ecocrop.csv')
