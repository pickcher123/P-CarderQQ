import type { PresetCardGroup } from './basketball-preset-cards';

/**
 * 棒球預查卡表（第 1～28 組，共 180 張）
 * 正面大圖依上排由左而右、再下排由左而右編號
 * 新台幣換算規則：Math.round(clValueUsd * 33)（不乘以 1.3）
 */
export const BASEBALL_PRESET_GROUPS: PresetCardGroup[] = [
  {
    "id": "bb-1",
    "groupNumber": 1,
    "label": "棒球正反1",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "1-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2026 Topps Baseball Stars Autograph Jac Caglianone #BSA-JC Auto RC PSA 8.5 Auto 9",
        "clValueUsd": 95,
        "twdPrice": 3135
      },
      {
        "inventoryCode": "1-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2024 Topps Chrome Rookie Autograph Jackson Chourio #RA-JC Purple Refractor /250 Auto RC PSA 10",
        "clValueUsd": 450,
        "twdPrice": 14850
      },
      {
        "inventoryCode": "1-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2024 Panini Prospect Edition Roman Anthony #11 Kaboom! PSA 8",
        "clValueUsd": 220,
        "twdPrice": 7260
      },
      {
        "inventoryCode": "1-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2024 Bowman Chrome Prospect Autograph Stiven Martinez #CPA-SM Refractor /499 1st Bowman Auto PSA 7",
        "clValueUsd": 25,
        "twdPrice": 825
      },
      {
        "inventoryCode": "1-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2021 Bowman Chrome Prospect Autograph Misael Urbina #CPA-MU Green Refractor /99 1st Bowman Auto PSA 10 Auto 10",
        "clValueUsd": 55,
        "twdPrice": 1815
      },
      {
        "inventoryCode": "1-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2019 Bowman Chrome Prospect Autograph Marco Luciano #CPA-ML Speckle Refractor 1st Bowman Auto PSA 10",
        "clValueUsd": 65,
        "twdPrice": 2145
      }
    ]
  },
  {
    "id": "bb-2",
    "groupNumber": 2,
    "label": "棒球正反2",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "2-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2025 Topps Finest Jacob Wilson #61 Black Refractor /20 RC PSA 10",
        "clValueUsd": 160,
        "twdPrice": 5280
      },
      {
        "inventoryCode": "2-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2017 Bowman Chrome Draft Autographs Jake Burger #CDA-JB Refractor /499 1st Bowman Auto BGS 9 Auto 10",
        "clValueUsd": 45,
        "twdPrice": 1485
      },
      {
        "inventoryCode": "2-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2023 Panini Chronicles Origins Rookie Signatures Taj Bradley #OPS-TB Gold /10 Auto RC PSA 9",
        "clValueUsd": 60,
        "twdPrice": 1980
      },
      {
        "inventoryCode": "2-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2024 Topps Cosmic Chrome Autograph Jackson Chourio #CCA-JC Gold Interstellar Refractor /50 Auto RC PSA 10",
        "clValueUsd": 650,
        "twdPrice": 21450
      },
      {
        "inventoryCode": "2-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2025 Topps Chrome Rookie Autograph Luisangel Acuna #RA-LA Orange Refractor /25 Auto RC PSA 9",
        "clValueUsd": 180,
        "twdPrice": 5940
      },
      {
        "inventoryCode": "2-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2024 Bowman's Best Jackson Chourio #38 Gold Lava Refractor /50 RC PSA 10",
        "clValueUsd": 150,
        "twdPrice": 4950
      }
    ]
  },
  {
    "id": "bb-3",
    "groupNumber": 3,
    "label": "棒球正反3",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "3-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2017 Bowman Draft Chrome Juan Soto #BDC-162 Refractor PSA 9",
        "clValueUsd": 65,
        "twdPrice": 2145
      },
      {
        "inventoryCode": "3-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2023 Topps Tier One Break Out Autograph Oswaldo Cabrera #BOA-OC2 /249 Auto RC PSA 9",
        "clValueUsd": 25,
        "twdPrice": 825
      },
      {
        "inventoryCode": "3-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2007 Bowman Sterling Prospects Todd Frazier #BSP-TF Refractor /199 Auto BGS 9 Auto 10",
        "clValueUsd": 35,
        "twdPrice": 1155
      },
      {
        "inventoryCode": "3-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2026 Panini Immaculate Collection Colt Emerson #76 /75",
        "clValueUsd": 15,
        "twdPrice": 495
      },
      {
        "inventoryCode": "3-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2026 Panini Donruss Elite Prospects Jared Thomas #183 Status /14",
        "clValueUsd": 18,
        "twdPrice": 594
      },
      {
        "inventoryCode": "3-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2019 Bowman Chrome Prospects Autographs Luis Gil #CPA-LGI 1st Bowman Auto PSA 10",
        "clValueUsd": 120,
        "twdPrice": 3960
      }
    ]
  },
  {
    "id": "bb-4",
    "groupNumber": 4,
    "label": "棒球正反4",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "4-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2024 Pulse Lumin Baseball Antonio Anderson #LA-AAN /15 Auto",
        "clValueUsd": 15,
        "twdPrice": 495
      },
      {
        "inventoryCode": "4-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2024 Pulse Lumin Baseball Johanfran Garcia #LA-JGA Red /65 Auto",
        "clValueUsd": 12,
        "twdPrice": 396
      },
      {
        "inventoryCode": "4-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2024 Pulse Lumin Baseball Jorge Ruiz #LA-JRU Blue /49 Auto",
        "clValueUsd": 10,
        "twdPrice": 330
      },
      {
        "inventoryCode": "4-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2025 Panini Donruss Optic Rated Prospect Ryan Sloan #159 Teal Prizm Auto",
        "clValueUsd": 25,
        "twdPrice": 825
      },
      {
        "inventoryCode": "4-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2024 Pulse Lumin Baseball Zack Showalter #LA-ZSH /99 Auto",
        "clValueUsd": 8,
        "twdPrice": 264
      },
      {
        "inventoryCode": "4-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2024 Pulse Lumin Baseball Dario Laverde #LA-DLV /99 Auto",
        "clValueUsd": 8,
        "twdPrice": 264
      }
    ]
  },
  {
    "id": "bb-5",
    "groupNumber": 5,
    "label": "棒球正反5",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "5-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2025 Topps Tribute Dansby Swanson #SOA-DS Stamp of Approval Relic /150",
        "clValueUsd": 12,
        "twdPrice": 396
      },
      {
        "inventoryCode": "5-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2026 Panini Immaculate Collection Josuar Gonzalez #66 /35",
        "clValueUsd": 15,
        "twdPrice": 495
      },
      {
        "inventoryCode": "5-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2026 Topps Finest Colson Montgomery #291 Rare Refractor /75 RC",
        "clValueUsd": 18,
        "twdPrice": 594
      },
      {
        "inventoryCode": "5-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2025 Topps Pro Debut Chrome Bladimir Restituyo #PDC-37 Gold Refractor /50",
        "clValueUsd": 6,
        "twdPrice": 198
      },
      {
        "inventoryCode": "5-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2025 Panini Three and Two Dante Nori #96 Teal /49",
        "clValueUsd": 8,
        "twdPrice": 264
      },
      {
        "inventoryCode": "5-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2026 Topps Update Justin Crawford #RRR-JC Rising Rookies Relic RC",
        "clValueUsd": 10,
        "twdPrice": 330
      }
    ]
  },
  {
    "id": "bb-6",
    "groupNumber": 6,
    "label": "棒球正反6",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "6-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2025 Topps Heritage Vladimir Guerrero Jr. #CCR-VG Clubhouse Collection Relic",
        "clValueUsd": 10,
        "twdPrice": 330
      },
      {
        "inventoryCode": "6-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2025 Topps Museum Collection Roy Campanella #61 Copper /249",
        "clValueUsd": 6,
        "twdPrice": 198
      },
      {
        "inventoryCode": "6-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2026 Panini Immaculate Collection Marcelo Mayer #MEM-MM Memorabilia Relic /99",
        "clValueUsd": 14,
        "twdPrice": 462
      },
      {
        "inventoryCode": "6-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2026 Panini USA Baseball Stars & Stripes Yohandy Morales #TM-YM Throwback Materials Relic",
        "clValueUsd": 6,
        "twdPrice": 198
      },
      {
        "inventoryCode": "6-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2025 Panini Donruss Josuar Gonzalez #JK-JG Jersey Kings Red Relic",
        "clValueUsd": 8,
        "twdPrice": 264
      },
      {
        "inventoryCode": "6-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2025 Topps Allen & Ginter Tony Perez #MFR-TP Framed Mini Relic",
        "clValueUsd": 8,
        "twdPrice": 264
      }
    ]
  },
  {
    "id": "bb-7",
    "groupNumber": 7,
    "label": "棒球正反7",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "7-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2024 Topps Update Bobby Witt Jr. #MLMU-BW Major League Material Relic",
        "clValueUsd": 12,
        "twdPrice": 396
      },
      {
        "inventoryCode": "7-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2026 Topps Tier One Fernando Tatis Jr. #SR-FT Shadow Relic /99",
        "clValueUsd": 18,
        "twdPrice": 594
      },
      {
        "inventoryCode": "7-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2026 Topps Tier One Jac Caglianone #TITR-JC Tier One Talent Relic /99",
        "clValueUsd": 20,
        "twdPrice": 660
      },
      {
        "inventoryCode": "7-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2025 Panini Donruss Chase DeLauter #JK-CD Jersey Kings Relic",
        "clValueUsd": 6,
        "twdPrice": 198
      },
      {
        "inventoryCode": "7-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2013 Panini USA Baseball Box Set Tommy Thorpe #20 Jumbo Jersey Relic",
        "clValueUsd": 5,
        "twdPrice": 165
      },
      {
        "inventoryCode": "7-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2024 Panini Select Brayden Taylor #SS-BT Selective Swatches Blue Prizm /49 Relic",
        "clValueUsd": 8,
        "twdPrice": 264
      }
    ]
  },
  {
    "id": "bb-8",
    "groupNumber": 8,
    "label": "棒球正反8",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "8-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2026 Panini Donruss Elite Hye-Seong Kim #ES-HK Elite Signatures Auto",
        "clValueUsd": 25,
        "twdPrice": 825
      },
      {
        "inventoryCode": "8-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2025 Topps Pro Debut Chrome Ryan Campos #PDC-141 Gold Refractor /50",
        "clValueUsd": 6,
        "twdPrice": 198
      },
      {
        "inventoryCode": "8-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2026 Topps Nolan Arenado #CC2-NA City Connect Swatch Collection Relic",
        "clValueUsd": 8,
        "twdPrice": 264
      },
      {
        "inventoryCode": "8-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2024 Panini Select Brock Porter #13 Concourse Tie-Dye Prizm /25",
        "clValueUsd": 8,
        "twdPrice": 264
      },
      {
        "inventoryCode": "8-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2026 Topps Update Zack Littell #US86 Green /99",
        "clValueUsd": 5,
        "twdPrice": 165
      },
      {
        "inventoryCode": "8-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2026 Topps Update Jacob Wilson #91RU-JWI 1991 Topps Baseball Relic Green /99",
        "clValueUsd": 15,
        "twdPrice": 495
      }
    ]
  },
  {
    "id": "bb-9",
    "groupNumber": 9,
    "label": "棒球正反9",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "9-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2025 Topps Pro Debut Chrome Nate Nankil #PDC-143 Orange Mini-Diamond Refractor /25",
        "clValueUsd": 8,
        "twdPrice": 264
      },
      {
        "inventoryCode": "9-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2025 Panini Donruss Marcelo Mayer #JK-MM Jersey Kings Red /99 Relic",
        "clValueUsd": 12,
        "twdPrice": 396
      },
      {
        "inventoryCode": "9-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2025 Topps Archives Cedric Mullins #31 Green /99",
        "clValueUsd": 5,
        "twdPrice": 165
      },
      {
        "inventoryCode": "9-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2025 Topps Update James Wood #AS-JW All-Star Stitches Relic RC",
        "clValueUsd": 18,
        "twdPrice": 594
      },
      {
        "inventoryCode": "9-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2026 Topps Chrome Connelly Early #129 Aqua Refractor /199 RC",
        "clValueUsd": 8,
        "twdPrice": 264
      },
      {
        "inventoryCode": "9-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2025 Topps Update Manny Ramirez #U90C-38 1990 Topps Chrome Silver Pack Green Mojo Refractor /50",
        "clValueUsd": 20,
        "twdPrice": 660
      }
    ]
  },
  {
    "id": "bb-10",
    "groupNumber": 10,
    "label": "棒球正反10",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "10-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2025 Topps Archives Bryce Harper #87BB-18 Boardwalk and Baseball Green /99",
        "clValueUsd": 20,
        "twdPrice": 660
      },
      {
        "inventoryCode": "10-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2025 Panini Prizm Baseball Ken Griffey Jr. #14 Dingers! /199",
        "clValueUsd": 12,
        "twdPrice": 396
      },
      {
        "inventoryCode": "10-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2026 Topps Tier One Ichiro #TILR-I Tier One Legend Relic /199",
        "clValueUsd": 35,
        "twdPrice": 1155
      },
      {
        "inventoryCode": "10-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2025 Topps Archives Aaron Judge #64SU-1 1964 Topps Stand-Ups",
        "clValueUsd": 6,
        "twdPrice": 198
      },
      {
        "inventoryCode": "10-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2025 Topps Allen & Ginter Chipper Jones #AGR-CJ Bat Relic",
        "clValueUsd": 10,
        "twdPrice": 330
      },
      {
        "inventoryCode": "10-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2025 Topps Update Series Tyler Mahle #US152 Gold /50",
        "clValueUsd": 5,
        "twdPrice": 165
      }
    ]
  },
  {
    "id": "bb-11",
    "groupNumber": 11,
    "label": "棒球正反11",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "11-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2026 Topps Finest Dansby Swanson #201 Rare Checkerboard Refractor",
        "clValueUsd": 5,
        "twdPrice": 165
      },
      {
        "inventoryCode": "11-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2025 Topps Archives Yoshinobu Yamamoto #64SU-14 1964 Topps Stand-Ups",
        "clValueUsd": 5,
        "twdPrice": 165
      },
      {
        "inventoryCode": "11-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2026 Bowman Chrome Sebastian Walcott #BCP-51 Sky Blue Refractor /499",
        "clValueUsd": 10,
        "twdPrice": 330
      },
      {
        "inventoryCode": "11-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2025 Panini Donruss Bobby Witt Jr. #JK-BWJ Jersey Kings Relic",
        "clValueUsd": 10,
        "twdPrice": 330
      },
      {
        "inventoryCode": "11-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2024 Topps 206 NPB Roki Sasaki #T205-13 Mini",
        "clValueUsd": 12,
        "twdPrice": 396
      },
      {
        "inventoryCode": "11-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2025 Topps Archives Aaron Judge #64SU-1 1964 Topps Stand-Ups",
        "clValueUsd": 6,
        "twdPrice": 198
      }
    ]
  },
  {
    "id": "bb-12",
    "groupNumber": 12,
    "label": "棒球正反12",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "12-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2026 Panini Donruss Elite Travis Bazzana #139 Prospects",
        "clValueUsd": 3,
        "twdPrice": 99
      },
      {
        "inventoryCode": "12-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2025 Topps Archives Nick Kurtz #64SU-25 1964 Topps Stand-Ups RC",
        "clValueUsd": 5,
        "twdPrice": 165
      },
      {
        "inventoryCode": "12-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2025 Panini Donruss Jim Thome #MAT-JT Materials Relic",
        "clValueUsd": 6,
        "twdPrice": 198
      },
      {
        "inventoryCode": "12-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2025 Topps Jace Jung #90R2-JAJ 1990 Topps Baseball Relic RC",
        "clValueUsd": 5,
        "twdPrice": 165
      },
      {
        "inventoryCode": "12-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2025 Topps Pro Debut Kavares Tears #PD-110 Gold /50",
        "clValueUsd": 5,
        "twdPrice": 165
      },
      {
        "inventoryCode": "12-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2025 Topps Pro Debut Chrome Boston Bateman #PDC-42 Gold Refractor /50",
        "clValueUsd": 8,
        "twdPrice": 264
      }
    ]
  },
  {
    "id": "bb-13",
    "groupNumber": 13,
    "label": "棒球正反13（僅5張）",
    "category": "棒球",
    "statusTag": "僅5張",
    "cards": [
      {
        "inventoryCode": "13-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2026 Panini USA Baseball Stars & Stripes Yariel Diaz #90 Prizm /20",
        "clValueUsd": 8,
        "twdPrice": 264
      },
      {
        "inventoryCode": "13-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2025 Topps Heritage Adley Rutschman #2 Green Border /99",
        "clValueUsd": 12,
        "twdPrice": 396
      },
      {
        "inventoryCode": "13-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2025 Topps Heritage Kris Bryant #CCR-KB Clubhouse Collection Bat Relic",
        "clValueUsd": 6,
        "twdPrice": 198
      },
      {
        "inventoryCode": "13-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2026 Topps Chrome Shane Bieber #21 Green Refractor /99",
        "clValueUsd": 8,
        "twdPrice": 264
      },
      {
        "inventoryCode": "13-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2025 Panini Donruss Albert Pujols #MAT-AP Materials Relic",
        "clValueUsd": 12,
        "twdPrice": 396
      }
    ]
  },
  {
    "id": "bb-14",
    "groupNumber": 14,
    "label": "棒球正反14",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "14-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2013 BBM Genesis Weekly Baseball Promotion Shohei Ohtani #WB2 Authentic Ball Card Printed Autograph RC",
        "clValueUsd": 550,
        "twdPrice": 18150
      },
      {
        "inventoryCode": "14-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2025 Topps Finest Shohei Ohtani #63 Common",
        "clValueUsd": 12,
        "twdPrice": 396
      },
      {
        "inventoryCode": "14-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2018 Panini Chronicles Shohei Ohtani #17 Press Proof /299 RC",
        "clValueUsd": 80,
        "twdPrice": 2640
      },
      {
        "inventoryCode": "14-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2025 Topps Heavy Lumber Shohei Ohtani #HL6 PSA 9",
        "clValueUsd": 340,
        "twdPrice": 11220
      },
      {
        "inventoryCode": "14-5BB",
        "position": "下排右（5）",
        "positionIndex": 5,
        "name": "2024 Bowman Shohei Ohtani #33 Pink /175 PSA 10",
        "clValueUsd": 150,
        "twdPrice": 4950
      }
    ]
  },
  {
    "id": "bb-15",
    "groupNumber": 15,
    "label": "棒球正反15",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "15-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2026 Topps Cosmic Chrome Star Clusters Dual Autograph Mike Trout / Albert Pujols #SCDA-PT Auto",
        "clValueUsd": 1500,
        "twdPrice": 49500
      },
      {
        "inventoryCode": "15-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2025 Topps Cosmic Chrome Stars in the Night Bobby Witt Jr. #STN-19",
        "clValueUsd": 120,
        "twdPrice": 3960
      },
      {
        "inventoryCode": "15-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2026 Topps Five Star Autograph Wyatt Langford #FSA-WL /25 Auto",
        "clValueUsd": 140,
        "twdPrice": 4620
      },
      {
        "inventoryCode": "15-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2026 Topps Tier 2 Masyn Winn #62 1/1",
        "clValueUsd": 200,
        "twdPrice": 6600
      },
      {
        "inventoryCode": "15-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2025 Topps Museum Collection Museum Framed Autographed Patch Mike Trout #MFAP-MT Gold Frame /10 Auto Patch",
        "clValueUsd": 650,
        "twdPrice": 21450
      },
      {
        "inventoryCode": "15-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2025 Topps Inception Inception Signings Kristian Campbell #IS-KC Gold Ink /95 Auto RC",
        "clValueUsd": 35,
        "twdPrice": 1155
      }
    ]
  },
  {
    "id": "bb-16",
    "groupNumber": 16,
    "label": "棒球正反16",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "16-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2026 Topps x KAWS Cal Raleigh #52 /75",
        "clValueUsd": 25,
        "twdPrice": 825
      },
      {
        "inventoryCode": "16-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2026 Bowman Chrome Prospects JJ Wetherholt #BCP-115 Orange Shimmer Refractor /25",
        "clValueUsd": 120,
        "twdPrice": 3960
      },
      {
        "inventoryCode": "16-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2026 Topps Chrome Ink Strokes Autograph Addison Barger #IS-ADB /5 Auto",
        "clValueUsd": 180,
        "twdPrice": 5940
      },
      {
        "inventoryCode": "16-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2026 Topps Cosmic Chrome Stella Nova Chase DeLauter #STN-17 Green /75 RC",
        "clValueUsd": 40,
        "twdPrice": 1320
      },
      {
        "inventoryCode": "16-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2025 Topps Chrome Update Matthew Lugo #USC166 Orange Refractor /25 RC",
        "clValueUsd": 35,
        "twdPrice": 1155
      },
      {
        "inventoryCode": "16-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2026 Topps x KAWS Derek Jeter #7 /99",
        "clValueUsd": 35,
        "twdPrice": 1155
      }
    ]
  },
  {
    "id": "bb-17",
    "groupNumber": 17,
    "label": "棒球正反17",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "17-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2026 Topps Cosmic Chrome Launched Into Orbit Fernando Tatis Jr. #LIO-24",
        "clValueUsd": 8,
        "twdPrice": 264
      },
      {
        "inventoryCode": "17-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2026 Topps Cosmic Chrome Riley Greene #181 Pink Nebula /150",
        "clValueUsd": 12,
        "twdPrice": 396
      },
      {
        "inventoryCode": "17-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2026 Topps Cosmic Chrome Zack Wheeler #144 Aqua Wave",
        "clValueUsd": 8,
        "twdPrice": 264
      },
      {
        "inventoryCode": "17-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2026 Topps Chrome Admit One Pete Crow-Armstrong #BTP-13",
        "clValueUsd": 10,
        "twdPrice": 330
      },
      {
        "inventoryCode": "17-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2025 Topps Chrome All-Etch Aaron Judge #CAE-2",
        "clValueUsd": 12,
        "twdPrice": 396
      },
      {
        "inventoryCode": "17-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2026 Topps Chrome Kevin McGonigle #16 X-Fractor RC",
        "clValueUsd": 25,
        "twdPrice": 825
      }
    ]
  },
  {
    "id": "bb-18",
    "groupNumber": 18,
    "label": "棒球正反18",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "18-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2025 Topps NOW Aaron Judge #838 ALDS",
        "clValueUsd": 8,
        "twdPrice": 264
      },
      {
        "inventoryCode": "18-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2025 Topps Pro Debut Chrome Autograph Fenwick Trimble #PDC-29 Blue Refractor /150 Auto",
        "clValueUsd": 15,
        "twdPrice": 495
      },
      {
        "inventoryCode": "18-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2025 Topps Pro Debut Chrome Autograph Robert Calaz #PDC-77 Blue Refractor /199 Auto",
        "clValueUsd": 25,
        "twdPrice": 825
      },
      {
        "inventoryCode": "18-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2025 Topps NOW Shohei Ohtani #OS-7 NL MVP",
        "clValueUsd": 12,
        "twdPrice": 396
      },
      {
        "inventoryCode": "18-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2024 Topps NOW Shohei Ohtani #202",
        "clValueUsd": 8,
        "twdPrice": 264
      },
      {
        "inventoryCode": "18-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2024 Topps NOW Shohei Ohtani #106",
        "clValueUsd": 8,
        "twdPrice": 264
      }
    ]
  },
  {
    "id": "bb-19",
    "groupNumber": 19,
    "label": "棒球正反19",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "19-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2024 Topps Inception Base Rookie & Emerging Star Autographs Junior Caminero #BRES-JCA /299 Auto RC",
        "clValueUsd": 65,
        "twdPrice": 2145
      },
      {
        "inventoryCode": "19-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2026 Topps 1991 Topps Chrome 35th Anniversary Autographs Junior Caminero #91TC-2 Gold /50 Auto",
        "clValueUsd": 85,
        "twdPrice": 2805
      },
      {
        "inventoryCode": "19-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2026 Bowman Chrome Prospects Wei-En Lin #BCP-125 Blue Speckle Refractor 1st Bowman",
        "clValueUsd": 18,
        "twdPrice": 594
      },
      {
        "inventoryCode": "19-4BB",
        "position": "下排中（4）",
        "positionIndex": 4,
        "name": "2025 Topps Pristine Corbin Burnes #288 Pristine Refractor Encased",
        "clValueUsd": 8,
        "twdPrice": 264
      }
    ]
  },
  {
    "id": "bb-20",
    "groupNumber": 20,
    "label": "棒球正反20",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "20-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2025 Topps Archives Mickey Mantle #252 Green /99",
        "clValueUsd": 15,
        "twdPrice": 495
      },
      {
        "inventoryCode": "20-2BB",
        "position": "上排中（2）",
        "positionIndex": 2,
        "name": "2025 Topps Archives 1984 Fan Favorites Autographs Luis Gonzalez #84FFA-LG Green /99 Auto",
        "clValueUsd": 20,
        "twdPrice": 660
      },
      {
        "inventoryCode": "20-3BB",
        "position": "上排右（3）",
        "positionIndex": 3,
        "name": "2025 Topps Archives 1964 Stand-Ups Jackson Chourio #64SU-22",
        "clValueUsd": 5,
        "twdPrice": 165
      },
      {
        "inventoryCode": "20-4BB",
        "position": "下排左（4）",
        "positionIndex": 4,
        "name": "2024 Topps Stadium Club Chrome Elly De La Cruz #48 RC",
        "clValueUsd": 12,
        "twdPrice": 396
      },
      {
        "inventoryCode": "20-5BB",
        "position": "下排中（5）",
        "positionIndex": 5,
        "name": "2025 Topps Update Jeff Criswell #US5 Gold /50 RC",
        "clValueUsd": 6,
        "twdPrice": 198
      },
      {
        "inventoryCode": "20-6BB",
        "position": "下排右（6）",
        "positionIndex": 6,
        "name": "2025 Panini Donruss Rated Prospect Konnor Griffin #123 /250",
        "clValueUsd": 15,
        "twdPrice": 495
      }
    ]
  },
  {
    "id": "bb-21",
    "groupNumber": 21,
    "label": "棒球正反21",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "21-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2020 Topps Luminaries Home Run Kings Autographs Andrew Benintendi #HRK-AB /15 Auto Encased",
        "clValueUsd": 35,
        "twdPrice": 1155
      },
      {
        "inventoryCode": "21-2BB",
        "position": "上排中左（2）",
        "positionIndex": 2,
        "name": "2017 Panini Flawless Dual Patch Autographs Dansby Swanson #IMPA-DS1 /25 Patch Auto RC",
        "clValueUsd": 90,
        "twdPrice": 2970
      },
      {
        "inventoryCode": "21-3BB",
        "position": "上排中右（3）",
        "positionIndex": 3,
        "name": "2026 Topps Chrome Black Autographs Colby Thomas #CBA-CT Gold Refractor /50 Auto RC Encased",
        "clValueUsd": 45,
        "twdPrice": 1485
      },
      {
        "inventoryCode": "21-4BB",
        "position": "上排右（4）",
        "positionIndex": 4,
        "name": "2026 Topps Chrome Black Ivory Autographs Mark McGwire #IVA-MM /35 Auto Encased",
        "clValueUsd": 110,
        "twdPrice": 3630
      },
      {
        "inventoryCode": "21-5BB",
        "position": "下排左（5）",
        "positionIndex": 5,
        "name": "2022 Panini Capstone Rookie Dual Memorabilia Luis Gil #RDM-LG /49 Dual Relic RC",
        "clValueUsd": 20,
        "twdPrice": 660
      },
      {
        "inventoryCode": "21-6BB",
        "position": "下排中左（6）",
        "positionIndex": 6,
        "name": "2022 Super Products Super Glow Authentic Autograph Orelvis Martinez #OM-5 Green /10 Auto Encased",
        "clValueUsd": 15,
        "twdPrice": 495
      },
      {
        "inventoryCode": "21-7BB",
        "position": "下排中右（7）",
        "positionIndex": 7,
        "name": "2025 Topps Pristine Autographs Jim Edmonds #PA-JE Blue Refractor /75 Auto Encased",
        "clValueUsd": 28,
        "twdPrice": 924
      },
      {
        "inventoryCode": "21-8BB",
        "position": "下排右（8）",
        "positionIndex": 8,
        "name": "2025 Topps City Connect Relic Gunnar Henderson #CC2-GH Relic",
        "clValueUsd": 15,
        "twdPrice": 495
      }
    ]
  },
  {
    "id": "bb-22",
    "groupNumber": 22,
    "label": "棒球正反22",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "22-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2025 Topps Home Field Advantage Cam Smith #HA-42 Case Hit RC",
        "clValueUsd": 45,
        "twdPrice": 1485
      },
      {
        "inventoryCode": "22-2BB",
        "position": "上排中左（2）",
        "positionIndex": 2,
        "name": "2025 Topps Stadium Club Beam Team Francisco Lindor #BT-20",
        "clValueUsd": 8,
        "twdPrice": 264
      },
      {
        "inventoryCode": "22-3BB",
        "position": "上排中右（3）",
        "positionIndex": 3,
        "name": "2025 Topps Pro Debut Chrome Aidan Miller #PDC-113 Refractor",
        "clValueUsd": 10,
        "twdPrice": 330
      },
      {
        "inventoryCode": "22-4BB",
        "position": "上排右（4）",
        "positionIndex": 4,
        "name": "2025 Topps 1990 All-Star 35th Anniversary George Brett #90AS-3",
        "clValueUsd": 4,
        "twdPrice": 132
      },
      {
        "inventoryCode": "22-5BB",
        "position": "下排左（5）",
        "positionIndex": 5,
        "name": "2026 Topps Series 1 Austin Wells #220 Gold /50",
        "clValueUsd": 18,
        "twdPrice": 594
      },
      {
        "inventoryCode": "22-6BB",
        "position": "下排中左（6）",
        "positionIndex": 6,
        "name": "2025 Topps Home Field Advantage Brooks Lee #HA-12 Case Hit RC",
        "clValueUsd": 35,
        "twdPrice": 1155
      },
      {
        "inventoryCode": "22-7BB",
        "position": "下排中右（7）",
        "positionIndex": 7,
        "name": "2025 Panini Prizm Heston Kjerstad #211 Cherry Blossom /20",
        "clValueUsd": 40,
        "twdPrice": 1320
      },
      {
        "inventoryCode": "22-8BB",
        "position": "下排右（8）",
        "positionIndex": 8,
        "name": "2024 Bowman Chrome Prospects Mario Baez #BCP-151 Red Lava Refractor /5 1st Bowman",
        "clValueUsd": 45,
        "twdPrice": 1485
      }
    ]
  },
  {
    "id": "bb-23",
    "groupNumber": 23,
    "label": "棒球正反23",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "23-1BB",
        "position": "上排左（1）",
        "positionIndex": 1,
        "name": "2025 Topps Pro Debut Chrome Autographs Jared Thomas #PDC-27 Gold Refractor /50 Auto",
        "clValueUsd": 25,
        "twdPrice": 825
      },
      {
        "inventoryCode": "23-2BB",
        "position": "上排中左（2）",
        "positionIndex": 2,
        "name": "2025 Topps Series 2 Aaron Nola #454 Gold /50 Relic",
        "clValueUsd": 20,
        "twdPrice": 660
      },
      {
        "inventoryCode": "23-3BB",
        "position": "上排中右（3）",
        "positionIndex": 3,
        "name": "2025 Topps Archives 1984 Fan Favorites Autographs Bret Saberhagen #84FFA-BSA Auto",
        "clValueUsd": 18,
        "twdPrice": 594
      },
      {
        "inventoryCode": "23-4BB",
        "position": "上排右（4）",
        "positionIndex": 4,
        "name": "2025 Panini Prizm Sensational Signatures Homer Bush Jr. #SS-HB Gold /10 Auto",
        "clValueUsd": 35,
        "twdPrice": 1155
      },
      {
        "inventoryCode": "23-5BB",
        "position": "下排左（5）",
        "positionIndex": 5,
        "name": "2025 Topps Chrome Nocturnal Bryce Harper #NOC-5",
        "clValueUsd": 35,
        "twdPrice": 1155
      },
      {
        "inventoryCode": "23-6BB",
        "position": "下排中左（6）",
        "positionIndex": 6,
        "name": "2025 Bowman Draft Chrome Carlos Lagrange #BDC-132 Green Refractor /99",
        "clValueUsd": 12,
        "twdPrice": 396
      },
      {
        "inventoryCode": "23-7BB",
        "position": "下排中右（7）",
        "positionIndex": 7,
        "name": "2026 Topps Chrome Roman Anthony #SE-13 RC",
        "clValueUsd": 20,
        "twdPrice": 660
      },
      {
        "inventoryCode": "23-8BB",
        "position": "下排右（8）",
        "positionIndex": 8,
        "name": "2026 Topps Chrome Star Clusters Shohei Ohtani / Mookie Betts / Freddie Freeman #TSC-2",
        "clValueUsd": 15,
        "twdPrice": 495
      }
    ]
  },
  {
    "id": "bb-24",
    "groupNumber": 24,
    "label": "棒球正反24",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "24-1BB",
        "position": "上排左一（1）",
        "positionIndex": 1,
        "name": "2024 Panini Prizm Prospect Signatures Jackson Chourio #PS-JC Red /99 Auto RC",
        "clValueUsd": 65,
        "twdPrice": 2145
      },
      {
        "inventoryCode": "24-2BB",
        "position": "上排左二（2）",
        "positionIndex": 2,
        "name": "2026 Panini Immaculate Collection Enshrined Tony Perez #ES-TP Red /35 Auto",
        "clValueUsd": 25,
        "twdPrice": 825
      },
      {
        "inventoryCode": "24-3BB",
        "position": "上排右二（3）",
        "positionIndex": 3,
        "name": "2026 Topps 1991 Topps Baseball Autograph Edgar Martinez #91A-EM Auto",
        "clValueUsd": 35,
        "twdPrice": 1155
      },
      {
        "inventoryCode": "24-4BB",
        "position": "上排右一（4）",
        "positionIndex": 4,
        "name": "2026 Panini Immaculate Collection Immaculate Ink Max Anderson #II-MA /99 Auto",
        "clValueUsd": 10,
        "twdPrice": 330
      },
      {
        "inventoryCode": "24-5BB",
        "position": "下排左一（5）",
        "positionIndex": 5,
        "name": "2025 Leaf Metal Diamonds in the Rough Brandon Sproat #DR-BS1 Red /10 Auto",
        "clValueUsd": 12,
        "twdPrice": 396
      },
      {
        "inventoryCode": "24-6BB",
        "position": "下排左二（6）",
        "positionIndex": 6,
        "name": "2025 Topps 1990 Topps Baseball Autograph Jake Mangum #90AU-JMN Auto RC",
        "clValueUsd": 10,
        "twdPrice": 330
      },
      {
        "inventoryCode": "24-7BB",
        "position": "下排右二（7）",
        "positionIndex": 7,
        "name": "2026 Bowman Chrome Under the Radar Colt Emerson #UR-4 Gold Auto",
        "clValueUsd": 85,
        "twdPrice": 2805
      },
      {
        "inventoryCode": "24-8BB",
        "position": "下排右一（8）",
        "positionIndex": 8,
        "name": "2026 Panini Immaculate Collection Canvas Creations Kevin McGonigle #CCS-KM /99 Auto",
        "clValueUsd": 40,
        "twdPrice": 1320
      }
    ]
  },
  {
    "id": "bb-25",
    "groupNumber": 25,
    "label": "棒球正反25",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "25-1BB",
        "position": "上排左一（1）",
        "positionIndex": 1,
        "name": "2025 Leaf Metal Dual Autograph Dontrelle Willis / Livan Hernandez #DA-9 /7 Dual Auto",
        "clValueUsd": 25,
        "twdPrice": 825
      },
      {
        "inventoryCode": "25-2BB",
        "position": "上排左二（2）",
        "positionIndex": 2,
        "name": "2025 Bowman Chrome 1st Prospect Autograph Joniel Hernandez #CPA-JHE Blue Mini-Diamond Refractor /150 Auto",
        "clValueUsd": 45,
        "twdPrice": 1485
      },
      {
        "inventoryCode": "25-3BB",
        "position": "上排右二（3）",
        "positionIndex": 3,
        "name": "2025 Topps Chrome Rookie Autograph Tirso Ornelas #AC-TO Red Refractor /5 Auto RC",
        "clValueUsd": 90,
        "twdPrice": 2970
      },
      {
        "inventoryCode": "25-4BB",
        "position": "上排右一（4）",
        "positionIndex": 4,
        "name": "2025 Panini Boys of Summer Prospect Materials Victor Hurtado #PM-VHT Auto Relic",
        "clValueUsd": 10,
        "twdPrice": 330
      },
      {
        "inventoryCode": "25-5BB",
        "position": "下排左一（5）",
        "positionIndex": 5,
        "name": "2022 Panini Select Signatures Tommy Edman #S-TE /299 Auto",
        "clValueUsd": 18,
        "twdPrice": 594
      },
      {
        "inventoryCode": "25-6BB",
        "position": "下排左二（6）",
        "positionIndex": 6,
        "name": "2026 Topps Finest Autograph Zach Cole #FA-ZC Purple Refractor /75 Auto RC",
        "clValueUsd": 20,
        "twdPrice": 660
      },
      {
        "inventoryCode": "25-7BB",
        "position": "下排右二（7）",
        "positionIndex": 7,
        "name": "2025 Topps Tier One Autographed Tier One Relics Torii Hunter #AT1R-TOH Green /25 Triple Relic Auto",
        "clValueUsd": 45,
        "twdPrice": 1485
      },
      {
        "inventoryCode": "25-8BB",
        "position": "下排右一（8）",
        "positionIndex": 8,
        "name": "2025 Leaf Bronx Legacy Gotham Greats Thurman Munson #GG-27 Quad Game-Used Relic",
        "clValueUsd": 35,
        "twdPrice": 1155
      }
    ]
  },
  {
    "id": "bb-26",
    "groupNumber": 26,
    "label": "棒球正反26",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "26-1BB",
        "position": "上排左一（1）",
        "positionIndex": 1,
        "name": "2026 Topps Chrome Nocturnal Pete Crow-Armstrong #NOC-33 SSP",
        "clValueUsd": 75,
        "twdPrice": 2475
      },
      {
        "inventoryCode": "26-2BB",
        "position": "上排左二（2）",
        "positionIndex": 2,
        "name": "2024 Topps Cosmic Chrome Freddie Freeman #66 Orange Galactic Refractor /25",
        "clValueUsd": 65,
        "twdPrice": 2145
      },
      {
        "inventoryCode": "26-3BB",
        "position": "上排右二（3）",
        "positionIndex": 3,
        "name": "2025 Topps Allen & Ginter Mini Lou Gehrig #6 /10",
        "clValueUsd": 80,
        "twdPrice": 2640
      },
      {
        "inventoryCode": "26-4BB",
        "position": "上排右一（4）",
        "positionIndex": 4,
        "name": "2026 Panini Immaculate Collection Enshrined Bill Mazeroski #ES-BM Gold /10 Auto",
        "clValueUsd": 45,
        "twdPrice": 1485
      },
      {
        "inventoryCode": "26-5BB",
        "position": "下排左一（5）",
        "positionIndex": 5,
        "name": "2026 Topps 1991 Topps Chrome Silver Pack Ken Griffey Jr. #91C-51 Aqua Refractor /199",
        "clValueUsd": 25,
        "twdPrice": 825
      },
      {
        "inventoryCode": "26-6BB",
        "position": "下排左二（6）",
        "positionIndex": 6,
        "name": "2025 Topps Pro Debut Future Cornerstones Samuel Basallo #FC-SB /99 Auto",
        "clValueUsd": 30,
        "twdPrice": 990
      },
      {
        "inventoryCode": "26-7BB",
        "position": "下排右二（7）",
        "positionIndex": 7,
        "name": "2025 Topps Pro Debut Chrome Jumbo Autograph Relic Marcelo Mayer Green Refractor /99 Auto Relic",
        "clValueUsd": 55,
        "twdPrice": 1815
      },
      {
        "inventoryCode": "26-8BB",
        "position": "下排右一（8）",
        "positionIndex": 8,
        "name": "2025 Topps Tier One Tier One Shots Jasson Dominguez #TOS-JDO /49 Auto",
        "clValueUsd": 75,
        "twdPrice": 2475
      }
    ]
  },
  {
    "id": "bb-27",
    "groupNumber": 27,
    "label": "棒球正反27",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "27-1BB",
        "position": "上排左一（1）",
        "positionIndex": 1,
        "name": "2025 Topps Cosmic Chrome Extraterrestrial Talent Coby Mayo #ETA-CMA Green Space Dust /75 Auto RC",
        "clValueUsd": 55,
        "twdPrice": 1815
      },
      {
        "inventoryCode": "27-2BB",
        "position": "上排左二（2）",
        "positionIndex": 2,
        "name": "2025 Panini Prizm Prospect Signatures Carson Benge #PS-CB Silver Prizm Auto",
        "clValueUsd": 18,
        "twdPrice": 594
      },
      {
        "inventoryCode": "27-3BB",
        "position": "上排右二（3）",
        "positionIndex": 3,
        "name": "2026 Topps Chrome Ink Strokes Autograph Alec Burleson #IS-AL Auto",
        "clValueUsd": 15,
        "twdPrice": 495
      },
      {
        "inventoryCode": "27-4BB",
        "position": "上排右一（4）",
        "positionIndex": 4,
        "name": "2025 Topps Major League Material Autograph Alec Burleson #MMAU-AB /25 Auto Relic",
        "clValueUsd": 30,
        "twdPrice": 990
      },
      {
        "inventoryCode": "27-5BB",
        "position": "下排左一（5）",
        "positionIndex": 5,
        "name": "2025 Topps Pro Debut Autograph Carson Benge #PD-55 Aqua /75 Auto",
        "clValueUsd": 25,
        "twdPrice": 825
      },
      {
        "inventoryCode": "27-6BB",
        "position": "下排左二（6）",
        "positionIndex": 6,
        "name": "2025 Panini Prizm Legendary Signatures Yadier Molina #LS-YM Light Blue Prizm Auto",
        "clValueUsd": 60,
        "twdPrice": 1980
      },
      {
        "inventoryCode": "27-7BB",
        "position": "下排右二（7）",
        "positionIndex": 7,
        "name": "2025 Topps Museum Collection Signature Swatches Triple Relic Brooks Lee #SPTRA-BL /50 Triple Relic Auto RC",
        "clValueUsd": 50,
        "twdPrice": 1650
      },
      {
        "inventoryCode": "27-8BB",
        "position": "下排右一（8）",
        "positionIndex": 8,
        "name": "2026 Bowman Chrome It Came to the League Leo De Vries #IT-17 /50",
        "clValueUsd": 35,
        "twdPrice": 1155
      }
    ]
  },
  {
    "id": "bb-28",
    "groupNumber": 28,
    "label": "棒球正反28",
    "category": "棒球",
    "cards": [
      {
        "inventoryCode": "28-1BB",
        "position": "上排左一（1）",
        "positionIndex": 1,
        "name": "2025 Topps Heritage Real One Autograph Hurston Waldrep #HW Auto RC",
        "clValueUsd": 25,
        "twdPrice": 825
      },
      {
        "inventoryCode": "28-2BB",
        "position": "上排左二（2）",
        "positionIndex": 2,
        "name": "2024 Topps Update Major League Material Paul Skenes #MLMU-PS Relic RC",
        "clValueUsd": 30,
        "twdPrice": 990
      },
      {
        "inventoryCode": "28-3BB",
        "position": "上排右二（3）",
        "positionIndex": 3,
        "name": "2026 Topps 1991 Topps Chrome Silver Pack Autograph Chase DeLauter #T91C-23 Gold Refractor /50 Auto RC",
        "clValueUsd": 70,
        "twdPrice": 2310
      },
      {
        "inventoryCode": "28-4BB",
        "position": "上排右一（4）",
        "positionIndex": 4,
        "name": "2026 Bowman Chrome Forces of the Diamond Kevin McGonigle #FOD-18 Blue Refractor",
        "clValueUsd": 15,
        "twdPrice": 495
      },
      {
        "inventoryCode": "28-5BB",
        "position": "下排左一（5）",
        "positionIndex": 5,
        "name": "2026 Topps Tribute Crest Calligraphy Autograph Andre Dawson #TCC-AD /199 Auto",
        "clValueUsd": 25,
        "twdPrice": 825
      },
      {
        "inventoryCode": "28-6BB",
        "position": "下排左二（6）",
        "positionIndex": 6,
        "name": "2026 Topps 1991 Topps Baseball Autograph Paul O'Neill #91A-PO Auto",
        "clValueUsd": 35,
        "twdPrice": 1155
      },
      {
        "inventoryCode": "28-7BB",
        "position": "下排右二（7）",
        "positionIndex": 7,
        "name": "2024 Leaf Futures Autograph Caden Bodine #A-CB4 Auto",
        "clValueUsd": 10,
        "twdPrice": 330
      },
      {
        "inventoryCode": "28-8BB",
        "position": "下排右一（8）",
        "positionIndex": 8,
        "name": "2025 Topps Tier One Prime Performers Autograph Steve Carlton #PPA-SC /25 Auto",
        "clValueUsd": 45,
        "twdPrice": 1485
      }
    ]
  }
];
