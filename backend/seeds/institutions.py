"""Colleges and universities that people can choose. Safe to load more than once.

Only a start: anyone can add their own. A short name in brackets helps the search.
"""

import uuid

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import Institution

_IDS = uuid.UUID("0c0f1f5e-2f0b-4a57-8a6e-5b1d3c9e7a42")

INSTITUTIONS: dict[str, list[tuple[str, str]]] = {
    "IN": [
        ("Indian Institute of Science (IISc)", "Bengaluru"),
        ("Indian Institute of Technology Bombay (IIT Bombay)", "Mumbai"),
        ("Indian Institute of Technology Delhi (IIT Delhi)", "New Delhi"),
        ("Indian Institute of Technology Madras (IIT Madras)", "Chennai"),
        ("Indian Institute of Technology Kanpur (IIT Kanpur)", "Kanpur"),
        ("Indian Institute of Technology Kharagpur (IIT Kharagpur)", "Kharagpur"),
        ("Indian Institute of Technology Roorkee (IIT Roorkee)", "Roorkee"),
        ("Indian Institute of Technology Guwahati (IIT Guwahati)", "Guwahati"),
        ("Indian Institute of Technology Hyderabad (IIT Hyderabad)", "Hyderabad"),
        ("National Institute of Technology Karnataka (NITK)", "Surathkal"),
        ("National Institute of Technology Tiruchirappalli (NIT Trichy)", "Tiruchirappalli"),
        ("National Institute of Technology Warangal (NIT Warangal)", "Warangal"),
        ("National Institute of Technology Calicut (NIT Calicut)", "Kozhikode"),
        ("International Institute of Information Technology Bangalore (IIITB)", "Bengaluru"),
        ("International Institute of Information Technology Hyderabad (IIITH)", "Hyderabad"),
        ("Birla Institute of Technology and Science, Pilani (BITS Pilani)", "Pilani"),
        ("R.V. College of Engineering (RVCE)", "Bengaluru"),
        ("B.M.S. College of Engineering (BMSCE)", "Bengaluru"),
        ("PES University (PESU)", "Bengaluru"),
        ("M.S. Ramaiah Institute of Technology (MSRIT)", "Bengaluru"),
        ("Dayananda Sagar College of Engineering (DSCE)", "Bengaluru"),
        ("Bangalore Institute of Technology (BIT)", "Bengaluru"),
        ("The National Institute of Engineering (NIE)", "Mysuru"),
        ("Christ University", "Bengaluru"),
        ("Bangalore University", "Bengaluru"),
        ("University of Mysore", "Mysuru"),
        ("Manipal Institute of Technology (MIT Manipal)", "Manipal"),
        ("Vellore Institute of Technology (VIT)", "Vellore"),
        ("SRM Institute of Science and Technology (SRMIST)", "Chennai"),
        ("Anna University", "Chennai"),
        ("PSG College of Technology (PSG Tech)", "Coimbatore"),
        ("Amrita Vishwa Vidyapeetham", "Coimbatore"),
        ("Jadavpur University", "Kolkata"),
        ("University of Delhi", "New Delhi"),
        ("Delhi Technological University (DTU)", "New Delhi"),
        ("University of Mumbai", "Mumbai"),
        ("Savitribai Phule Pune University", "Pune"),
        ("Osmania University", "Hyderabad"),
        ("Indira Gandhi National Open University (IGNOU)", "New Delhi"),
    ],
    "US": [
        ("Massachusetts Institute of Technology (MIT)", "Cambridge"),
        ("Stanford University", "Stanford"),
        ("Carnegie Mellon University (CMU)", "Pittsburgh"),
        ("University of California, Berkeley (UC Berkeley)", "Berkeley"),
        ("Georgia Institute of Technology (Georgia Tech)", "Atlanta"),
    ],
    "GB": [
        ("University of Cambridge", "Cambridge"),
        ("University of Oxford", "Oxford"),
        ("Imperial College London", "London"),
        ("University of Edinburgh", "Edinburgh"),
    ],
    "CA": [("University of Toronto", "Toronto"), ("University of Waterloo", "Waterloo")],
    "DE": [
        ("Technical University of Munich (TUM)", "Munich"),
        ("Technische Universität Berlin (TU Berlin)", "Berlin"),
        ("RWTH Aachen University", "Aachen"),
    ],
    "CH": [("ETH Zurich", "Zurich")],
    "NL": [("Delft University of Technology (TU Delft)", "Delft")],
    "ES": [("Universidad Politécnica de Madrid (UPM)", "Madrid")],
    "FR": [("Sorbonne University", "Paris")],
    "SG": [("National University of Singapore (NUS)", "Singapore")],
    "JP": [("The University of Tokyo", "Tokyo")],
    "AU": [("The University of Melbourne", "Melbourne")],
    "BR": [("Universidade de São Paulo (USP)", "São Paulo")],
    "NG": [("University of Lagos", "Lagos")],
    "LK": [("University of Moratuwa", "Moratuwa")],
    "BD": [("Bangladesh University of Engineering and Technology (BUET)", "Dhaka")],
    "NP": [("Tribhuvan University", "Kathmandu")],
}


def institution_id(name: str, country_code: str) -> uuid.UUID:
    return uuid.uuid5(_IDS, f"{country_code}:{name}")


def load_institutions(session: Session) -> None:
    session.execute(
        insert(Institution)
        .values(
            [
                {
                    "id": institution_id(name, country),
                    "name": name,
                    "city": city,
                    "country_code": country,
                }
                for country, listed in INSTITUTIONS.items()
                for name, city in listed
            ]
        )
        .on_conflict_do_nothing()
    )
