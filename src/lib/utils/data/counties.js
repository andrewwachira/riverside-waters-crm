const counties =  
	[
		{
			county:"Select here...",
			area : [""],
			value : "",
			index : 0
		},
		{
			county : "Baringo",
			area : ["Eldana Ravine Town","Kabarnet Town","Kabartonjo Town","Marigat Town","Mogotio Town","Sacho Town"],
			value : "Baringo",
			index : 1
		},
		{
			county : "Bomet" , 
			area : ["Bomet Town","Kaplong Town","Kimulot Town","Longisa Town","Mogosiek Town","Mulot Town","Silibwet Town","Sotik Town","Tenwek Town"],
			value : "Bomet",
			index : 2
		},
		{
			county : "Bungoma", 
			area : ["Bokolo Town","Bumula Town","Bungoma Town","Cheptais Town","Chwele Town","Kamukuywa Town","Kimaeti Town","Kimilili Town","Malakisi Town","Misikhu Town","Naitiri Town","Nzoiya Town","Sangalo Town","Sirakaru Town","Sirisia Town","Teremi Town","Tongaren Town","Webuye Town"],
			value : "Bungoma",
			index : 3
		},
		{
			county : "Busia",
			area : ["Busia Town","Butula Town","Funyula Town","Lungulu Town","Malaba Town","Nambale Town","Nangina Town","Port Victoria","Teso Town"],
			value : "Busia",
			index : 4
		},
		{
			county : "Elgeyo Marakwet",
			area : ["Iten Town","Kamwosor Town","Kapsowar Town","Kenya Flouspan","Kocholwo Town"],
			value : "Elgeyo Marakwet",
			index : 5
		},
		{
			county : "Embu",
			area : ["Embu Town","Ena Town","Gitaru Town","Ishiara/Kanyuambura","Runyenjes Town","Saikago Town"],
			value : "Embu",
			index : 6
		},
		{
			county : "Garissa",
			area : ["Garissa Town"],
			value : "Garissa",
			index : 7
		},
		{
			county : "Homa Bay",
			area : ["Asumbi Town","Homa Bay Town","Kendu Bay Town","Kosele Town","Mawego Town","Mbita Town","Ndthiwa Town","Orero Town","Oyugis Town","Sindo Town","Sondu Town","Suari Ind."],
			value : "Homa Bay",
			index : 8
		},
		{
			county : "Isiolo", 
			area : ["Isiolo Town","Kinna Town"],
			value : "Isiolo",
			index : 9
		},
		{
			county : "Kajiado",
			area : ["Isinya Town","Kajiado Town","Kiserian Town","Kitengela Town","Magadi Town","Namanga Town","Ngong Town","Oloitoktok Town","Ongata Rongai Town"],
			value : "Kajiado",
			index : 10
		},
		{
			county : "Kakamega",
			area : ["Bukura Town","Butali Town","Butere Town","Eregi TTC","Kakamega Town","Kakamega TTC and Schools","Khwisero Town","Likuyani Town","Lugari Town","Malava Town","Matete Town","Mumias Town","Shibwe Town","West Kenya Co"],
			value : "Kakamega",
			index : 11
		},
		{
			county : "Kericho",
			area : ["Changoi Town","Chepseon Town","Kabianga Town","Kapkaket Town","Kapsoit Town","Litein Town","Londoiani Town","Roret Town","Sosiot Town"],
			value : "Kericho",
			index : 12
		},
		{
			county : "Kiambu",
			area : ["Banana Town","Cianda","Gachie","Gachororo","Gatuanyaga","Gatundu Town","Gitambaya","Gitaru","Githunguri Town","Ikinu","Immaculate Heart Hopital","Juja Farm","Juja Town","Kabati","Kahawa Sukari","Kahawa Wendani","Kalimoni","Kamakis","Kamandura","Kamwangi Town","Kanyariri","Karai","Kariranan Estate","Karuga Town","Kenyatta Road","Kiambaa","Kiambu Town","Kiganjo (Thika)","Kihara","Kihunguro","Kijabe Girls","Kijabe Town","Kikuyu Town","Kimbo","Kimende","Kinoo","Kirigiti","Landless","Lari Boys","Limuru Girls","Limuru Town","Lower Kabete","Makongeni","MaryHill Girls","Matangi","Matata Tea Factory","Membley","Mirithu Girls","Muchatha","Muguga","Mwihoko","Ndenderu","Ndumberi Town","Ngecha","Ngoingwa","Regen","Riabai","Rironi","Ruaka","Ruiru Town","Section 9","Sigona","St.Mary's Thigio","Tatu City","Thika Town","Thindigua Town","Thogoto","Tigoni","Ting'ang'a","Uplands","Wangige","Witeithie","Zambezi"],
			value : "Kiambu",
			index : 13
		},
		{
			county : "Kilifi",
			area : ["Bamba Town","Chonyi Town","Chumani Town","Dzitsoni Town","Jaribuni Town","Kaloleni Town","Kilifi Town","Kinarani Kaloleni","Magogoni Town","Malindi Town","Mariakani Town","Mazeras Town","Ngerenya Town","Rabai Town","Takaungu Town","Tsangasini Town","Vipingo","Watamu Town"],
			value : "Kilifi",
			index : 14
		},
		{
			county : "Kirinyaga",
			area : ["Baricho Town","Kaglo Town","Kerugoya Town","Kianyaga Town","Kutus Town","Makutano Town","Mikinduri Town","Mwea Town","Sagana Town"],
			value : "Kirinyaga",
			index : 15
		},
		{
			county : "Kisii",
			area : ["Gianchore Tea","Humbe Town","Itumbe Tea","Kebingo Town","Kumbu Town","Kiamokana Town","Kisii Town","Nyamache Town","Nyanguso Town","Nyankoba Tea","Nyasiongo Town","Ogembo Town","Tabaka Town"],
			value : "Kisii",
			index : 16
		},
		{
			county : "Kisumu",
			area : ["Ahero Town","Awasi Town","Chemelil Town","Katito Town","Kisumu Town","Koru Town","Maseno Town","Miwani Town","Muhotoni Town","Nyabondo Town","Nyilima Town","Sondu Town","Songhor Town"],
			value : "Kisumu",
			index : 17
		},
		{
			county : "Kitui",
			area : ["Kitui Town","Kwa Vonza/S.E University","Muthale Town","Mutomo Town","Mwingi Town"],
			value : "Kitui",
			index : 18
		},
		{
			county : "Laikipia",
			area : ["Bodet Town","Laikipia Town","Marmanet/Oljabet","Nanyuki Town","Nyahururu Town","Oljoorok Town","Rumuruti Town","Wiyumirire Town"],
			value : "Laikipia",
			index : 19
		},
		{
			county : "Lamu",
			area : ["Lamu Town","Manda Bay","Mpeketoni Town","Witu Town"],
			value : "Lamu",
			index : 20
		},
		{
			county : "Machakos",
			area : [ "Athi River Town","Kagundo Town","Kathiani Town","Joska","Kamulu","Kithimani Town","Machakos Town","Malaa Town","Masii Town","Matuu Town","Mlolongo","Mwala Town","Syokimau","Tala Town","Wamunyu Town"],
			value : "Machakos",
			index : 21
		},
		{
			county : "Makueni", 
			area : ["Emali Town","Kibwezi Town","Kikima Town","Kilungu/Nuguni","Makindu Town","Mbooni/Kikima","Mtito Andei Town","Sultan Hamud Town","Tawa Town","Wote Town"],
			value : "Makueni",
			index : 22
		},
		{
			county : "Mandera", 
			area :  ["Mandera Town"],
			value : "Mandera",
			index : 23
		},
		{
			county : "Marsabit",
			area : ["Marsabit Town"],
			value : "Marsabit",
			index : 24
		},
		{
			county : "Meru",
			area : ["Athiru Town","Chaari Town","Giaki Town","Githongo Town","Igembe Tea Factory","Igoji Town","Imnti Tea Factory","Kibirichia Town","Kiegoi Town","Kiengu Town","Kiirua Town","Kinoro Tea Factory","Kionyo Town","Laare Town","Marania Farm","Maua Town","Meru Town","Mitunguu Town","Mutuati Town","Mwirigi Town","Nkabune Town","Nkubu Town","Timau Town"],
			value : "Meru",
			index : 25
		},
		{
			county : "Migori",
			area  : ["Awendo Town","Gogo Hydro Power","Isebania Town","Karungu Town","Migori Town","Oyani Town","Rachuonyo Town","Rongo Town","Sori Town"],
			value : "Migori",
			index : 26
		},
		{
			county : "Mombasa",
			area : ["Jabani Kaloleni","Mombasa Town","Mtongwe","Mtwapa Town","Shelly Beach","Weighbridge"],
			value : "Mombasa",
			index : 27
		},
		{
			county : "Muranga",
			area  : ["Gatanga","Githumu Town","Ikumbi Tea Factory","Ithanga Town","Kagari Town","Kangema Town","Kiriaini Town","Makomboki Tea Factory","Makuyu Town","Murang'a Town","Murarandia Town","Nduti Tea Factory","Ngere Tea Factory","Njiiris HighSchool","Sabasaba Town"],
			value : "Muranga",
			index : 28
		},
		{
			county : "Nairobi",
			area : ["Adams Arcade","Baba Dogo","Bahati","Bomas","BuruBuru","California","Chokaa","Clay City","Dagoretti","Dandora","Donholm","Eastleigh","Embakasi","Embakasi Village","Fedha","Galleria","Garden Estate","Gigiri","Gikomba","Githurai 44","Githurai 45","Golf Course","Greenspan","Hamza","Harambee","Hardy","Highridge","Hunters","Hurlingham","Huruma","Imara daima","Industrial Area","Jacaranda","Jamhuri Park","Jericho","JKIA","Jogoo road","Kabete","Kabiria","Kahawa","Kahawa West","Kaloleni","Kangemi","Karen","Kariobangi","Kariobangi North","Kariobangi South","Kasarani","Kawangware","Kayole","Kiamaiko","Kibera","Kileleshwa","Kilimani","Kitisuru","Komarock","Korogocho","Kware","Kyuna","Langata","Lavington","Loresho","Lucky Summer","Lumumba Drive","Lunga Lunga","Madaraka","Makadara","Marurui","Masimba","Mathare","Mathare North","Matopeni","Mbotela","Mihango","Mirema","Mountain View","Mowlem","Muthaiga","Mutuini","Mwiki","Nairobi CBD","Nairobi west","Ngara","Ngong road","Ngumo","Njiru","Nyari","Nyayo Highrise","Otiende","Pangani","Parklands","Pipeline","Ridgeways","Riruta","Rosslyn","Roysambu","Ruai","Ruaraka","Runda","Ruthimitu","Saika","Satellite","Seasons","Shauri Moyo","South B","South C","Southlands","Soweto","Spring Valley","Sunton","Tassia","Tena","Thome","Uhuru Estate","Umoja","Upper Hill","Utalii","Utawala","Uthiru","Viwandani","Waithaka","Westgate","Westlands","Woodley","Zimmerman"],
			value : "Nairobi",
			index : 29
		},
		{
			county : "Nakuru", 
			area : ["Bahati Town","Bogoria Town","Egerton University","Elburgon Town","Elementaita Town","GilGil St Marys Hospital","Gilgil Town","Kabarak","Mai Mahiu Town","Molo Town","Nakuru Town","Ndundori Town","Naivasha Town","Njoro Town","Olengurone Town","Olkaria/Kengen","Oserian Town","Rongai Town","Siruai Town","Subukia Town","Valley Lodge"],
			value : "Nakuru",
			index : 30
		},
		{
			county : "Nandi",
			area: ["Kapsabet Town","Kaptumo Town","Lessos Town","Mosoriot Town","Serem Town"],
			value : "Nandi",
			index : 31
		},
		{
			county : "Narok",
			area: ["Kilgoris Town","Narok Town","Ntulele Town","Olulunga Town","Suswa Town"],
			value : "Narok",
			index : 32
		},
		{
			county : "Nyamira",
			area: ["Keroka Town","Nyamira Town","Tombe Town"],
			value : "Nyamira",
			index : 33
		},
		{
			county : "Nyandarua",
			area: ["Busara Forest View","Engineer Town","Kinangop Town","Ndaragwwa Town","Nguntu Njeru Town","Njabini Town","Ol Kalau Town"],
			value : "Nyandarua",
			index : 34
		},
		{
			county: "Nyeri",
			area : ["Kagumo Town","Karatina Town","Kiganjo Town","Mukurweini Town","Narumoro Town","Nyeri Town","Othaya Town"],
			value : "Nyeri",
			index : 35
		},
		{
			county:	"Samburu",
			area : ["Kisima Town","Maralal Town","Samburu Town"],
			value : "Samburu",
			index : 36
		},
		{
			county :"Siaya",
			area : ["Bondo Town","Madiany Town","Malanga Town","Siaya Town","Ugunja Town","Ukwala Town","Usenge Town"],
			value : "Siaya",
			index : 37
		},
		{
			county :"Taita Taveta",
			area : ["Mwatate Town","Tavata Town","Voi Town","Wesu Town","Wundanyi Town"],
			value : "Taita Taveta",
			index : 38
		},
		{
			county : "Tana River",
			area : ["Bura Town","Garsen Town","Ngao Town"],
			value : "Tana River",
			index : 39
		},
		{
			county: "Trans Nzoia",
			area : ["Edebss Town","Kitale Town","Shikhendu Town"],
			value : "Trans Nzoia",
			index : 40
		},
		{
			county: "Uasin Gishu" ,
			area : ["Baraton Town","Burnt Forest Town","Chepkoilel campus","Eldoret Town","Flax Town","Moi Barracks","Moi University","Moi's Bridge Town","Nandi Hills Town","Nangili Town","Soy Town","Turbo Town","Ziwa Town"],
			value : "Uasin Gishu",
			index : 41
		},
		{
			county:	"Vihiga",
			area : ["Bunyore Town","Chamakanga Town","Chavakali Town","Hamisi Town","Kaimosi Tea Estates","Kaimosi Town","Luanda Town","Mbale Town","Mudete Town","Sabatia Town","Shamakhokho Town","Shiru Town" ],
			value : "Vihiga",
			index : 42
		},
		{
			county:	"Wajir",
			area : ["Wajir Town"],
			value : "Wajir",
			index : 43
		},
		{
			county:	"West Pokot",
			area : ["Kacheliba Town","Kapenguria Town","Ortum Town","Sigor Town","Turwei Town"],
			value : "West Pokot",
			index : 44

		}
	]

module.exports = {counties};