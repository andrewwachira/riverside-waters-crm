import mongoose from "mongoose";

const clientSchema = new mongoose.Schema(
    {
        firstName:{type:String, required:true},
        lastName:{type:String, required:true},
        // Kenyan mobiles only, stored as "254XXXXXXXXX" (the SMS gateway's format); see src/lib/utils/phone.js.
        // Checked when a client is created. A few older records still hold invalid numbers;
        // editing them through the app requires entering a valid number.
        phoneNumber : {type:String, required:true, unique:true, match:[/^254[17]\d{8}$/, "Phone number must be a Kenyan mobile in 254XXXXXXXXX format"]},
        county : {type:String, required:true,default : "Nairobi"},
        residence:{type:String,required:true},
        contactPerson:{
            name: {type:String},
            phoneNumber:{type:String}
        },
        dateOfInstallation : {type:Date, required:true},
        isActive : {type:Boolean,default:true}
    },
    {
        timestamps:true
    }
) 

const Client = mongoose.models?.Client || mongoose.model("Client",clientSchema);
export default Client;