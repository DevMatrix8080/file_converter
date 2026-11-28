import argparse
import cv2
import os


def estrai_frame(video_path, output_dir="frames", soglia_laplaciano=100.0):
    # Apre il video in streaming: legge un frame alla volta, niente caricamento in memoria
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        print(f"Errore: impossibile aprire '{video_path}'")
        return

    # 1. Rileva orientamento confrontando larghezza e altezza
    larghezza = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    altezza = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    if larghezza > altezza:
        orientamento = "orizzontale"
    elif altezza > larghezza:
        orientamento = "verticale"
    else:
        orientamento = "quadrato"
    print(f"Risoluzione: {larghezza}x{altezza} -> {orientamento}")

    os.makedirs(output_dir, exist_ok=True)

    letti = salvati = scartati = 0
    while True:
        # 2. Lettura frame per frame (streaming, nessun caricamento totale)
        ret, frame = cap.read()
        if not ret:
            break
        letti += 1

        # 3. Filtro anti-sfocatura: varianza del Laplaciano sul canale di grigio
        grigio = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        varianza = cv2.Laplacian(grigio, cv2.CV_64F).var()
        if varianza < soglia_laplaciano:
            scartati += 1
            continue

        # 4. Salva i frame validi come JPG con nomi progressivi
        salvati += 1
        cv2.imwrite(os.path.join(output_dir, f"frame_{salvati:03d}.jpg"), frame)

    cap.release()
    print(f"Letti: {letti} | Salvati: {salvati} | Scartati (sfocati): {scartati}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Estrae frame JPG da un video scartando quelli sfocati."
    )
    parser.add_argument("video", help="Percorso del video di input")
    parser.add_argument(
        "-o", "--output", default="frames", help="Cartella di output (default: frames)"
    )
    parser.add_argument(
        "-t",
        "--soglia",
        type=float,
        default=100.0,
        help="Soglia varianza Laplaciano (default: 100.0)",
    )
    args = parser.parse_args()

    estrai_frame(args.video, args.output, args.soglia)
