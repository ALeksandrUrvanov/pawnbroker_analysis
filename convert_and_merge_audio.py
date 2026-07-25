import os
import glob
from pathlib import Path
from moviepy import VideoFileClip, concatenate_audioclips


def convert_avi_to_mp3_and_merge(input_folder, output_file):
    """
    Конвертирует все AVI файлы из папки в MP3 и склеивает их в один файл
    
    Args:
        input_folder: путь к папке с AVI файлами
        output_file: путь к выходному MP3 файлу
    """
    input_path = Path(input_folder)
    
    if not input_path.exists():
        print(f"Ошибка: папка {input_folder} не существует")
        return
    
    avi_files = sorted(glob.glob(str(input_path / "*.avi")))
    
    if not avi_files:
        print(f"Ошибка: не найдено AVI файлов в папке {input_folder}")
        return
    
    print(f"Найдено {len(avi_files)} AVI файлов")
    
    audio_clips = []
    
    for i, avi_file in enumerate(avi_files, 1):
        print(f"[{i}/{len(avi_files)}] Обработка: {Path(avi_file).name}")
        
        try:
            video = VideoFileClip(avi_file)
            if video.audio is not None:
                audio_clips.append(video.audio)
            else:
                print(f"  Предупреждение: файл не содержит аудиодорожку")
                video.close()
        except Exception as e:
            print(f"  Ошибка при обработке {avi_file}: {e}")
            continue
    
    if not audio_clips:
        print("Ошибка: не найдено аудиодорожек для склейки")
        return
    
    print(f"\nСклейка {len(audio_clips)} аудиодорожек в один файл...")
    
    final_audio = concatenate_audioclips(audio_clips)
    
    print(f"Сохранение в {output_file}...")
    final_audio.write_audiofile(output_file, codec='mp3', bitrate='64k', fps=16000)
    
    print("\nЗакрытие файлов...")
    final_audio.close()
    for clip in audio_clips:
        clip.close()
    
    print(f"\nГотово! Результат сохранен в: {output_file}")


if __name__ == "__main__":
    input_folder = "data/095_07_10_25"
    output_file = "data/095_07_10_25_merged.mp3"
    
    convert_avi_to_mp3_and_merge(input_folder, output_file)

