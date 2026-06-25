import os
import urllib.request

def download_dataset():
    data_dir = 'data'
    os.makedirs(data_dir, exist_ok=True)
    csv_path = os.path.join(data_dir, 'Churn_Modelling.csv')
    
    url = "https://raw.githubusercontent.com/erkansirin78/datasets/master/Churn_Modelling.csv"
    
    if os.path.exists(csv_path):
        print(f"Dataset already exists at: {csv_path}")
        return csv_path
        
    print(f"Downloading dataset from {url}...")
    try:
        urllib.request.urlretrieve(url, csv_path)
        print(f"Successfully downloaded dataset to {csv_path}")
        return csv_path
    except Exception as e:
        print(f"Error downloading dataset: {e}")
        # Let's try an alternative backup URL if the primary fails
        backup_url = "https://raw.githubusercontent.com/selva86/datasets/master/Churn_Modelling.csv"
        print(f"Trying backup URL: {backup_url}...")
        try:
            urllib.request.urlretrieve(backup_url, csv_path)
            print(f"Successfully downloaded dataset from backup to {csv_path}")
            return csv_path
        except Exception as ex:
            print(f"Failed to download from backup URL: {ex}")
            raise ex

if __name__ == "__main__":
    download_dataset()
